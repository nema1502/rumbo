// In English: only in the sample event, the open pass lends itself to the scanner of the same browser, so that one person with one
// device can do both sides. The scanner builds the same QR text the pass shows, and reads it like the camera would. Where everything
// happens in one tab, as in the browsers that come inside other apps, opening the scanner closes the pass: the tab remembers for a
// while which pass it came from, and the scanner opens it again with its own key.
//
// Solo en el evento de muestra: la credencial abierta se presta al escáner de este mismo navegador, para que una persona con un
// solo aparato haga los dos lados. No se copia el texto del QR, que vence a los 20 segundos y en un celular la pestaña de atrás
// queda congelada: se deja lo mismo con lo que la credencial lo arma, y el escáner lo arma en el momento, con la llave que
// este navegador ya tenía. La presta solo el recorrido del evento de muestra (components/pass/useSampleTour.ts), que en otro no existe.
//
// Con una sola pestaña (el navegador que traen adentro otras apps), abrir el escáner cierra la credencial, y lo prestado se va con
// ella. Lo que queda es de cuál viene esa pestaña, por un rato y sin nada con que armar su QR: con eso el escáner la vuelve a abrir,
// como la abriría su enlace, y la tiene en la mano mientras esa página siga ahí.
import { browserStore, keepsCookies, tabStore, type Store } from "./browser-store.ts";
import type { GuideStepId } from "./guia-muestra.ts";
import { getJson } from "./http.ts";
import { NIGHT_QUERY } from "./luz-credencial.ts";
import { certifiedPhone, currentPayload } from "./qr-celular.ts";
import type { LiveGrant } from "./qr-live.ts";

/** En el navegador, la última credencial de muestra. En la pestaña, de cuál viene. */
const LAST = "rumbo.muestra.credencial";
const TRAIL = "rumbo.muestra.viene";
/** Una vuelta por la puerta y la mesa, con tiempo de sobra. */
const A_WHILE_MS = 15 * 60_000;
const REOPEN_MS = 8_000;

/** La última credencial de muestra de este navegador. */
export interface SamplePass {
  eventId: string;
  passId: string;
  /** El nombre inventado con el que entró. */
  name: string;
  /** La clave del enlace de la credencial, para volver a ella. */
  accessKey: string;
  /** Lo que trae su entrada: a las otras mesas no tiene a qué ir. */
  benefits: string[];
  /** Con lo que se arma su QR. Está solo mientras la credencial está abierta. */
  grant?: LiveGrant;
  /** Hasta cuándo está prestada, si nadie la vuelve a prestar: un navegador que se cierra de golpe no avisa. */
  until?: number;
}
export type LentPass = SamplePass & { grant: LiveGrant };

/** De qué credencial salió una pestaña, y con qué botón de la guía. */
interface Trail {
  pass: SamplePass;
  by: GuideStepId;
  until: number;
}

function read<Saved>(store: Store | null, key: string): Saved | null {
  try {
    return JSON.parse(store?.getItem(key) ?? "null") as Saved | null;
  } catch {
    return null;
  }
}

function write(store: Store | null, key: string, value: SamplePass | Trail): void {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    /* este navegador no guarda nada */
  }
}

/** Lo que alcanza para volver a ella, y no para armar su QR. */
const closed = ({ grant: _grant, until: _until, ...rest }: SamplePass): SamplePass => rest;

export const isLent = (pass: SamplePass | null, nowMs = Date.now()): pass is LentPass => Boolean(pass?.grant) && (pass?.until ?? 0) > nowMs;

// ---------- Para las otras pestañas de este navegador ----------

export function lendPass(store: Store | null, pass: LentPass, nowMs = Date.now()): void {
  write(store, LAST, { ...pass, until: nowMs + A_WHILE_MS });
}

/** La credencial se cerró: ya no se puede leer, y queda cómo volver a ella. Si después se abrió otra, no se toca. */
export function takeBackPass(store: Store | null, passId: string): void {
  const pass = read<SamplePass>(store, LAST);
  if (pass?.passId === passId) write(store, LAST, closed(pass));
}

/** La última credencial de ese evento en este navegador, abierta o no, o null. */
export function lastPass(store: Store | null, eventId: string, nowMs = Date.now()): SamplePass | null {
  const pass = read<SamplePass>(store, LAST);
  if (!pass?.passId || pass.eventId !== eventId) return null;
  if (!pass.grant || isLent(pass, nowMs)) return pass;
  // Se cerró sin avisar: lo que sirve para armar su QR se borra apenas alguien lo mira.
  takeBackPass(store, pass.passId);
  return closed(pass);
}

// ---------- Para esta misma pestaña ----------

/** La persona sale de su credencial por un botón de la guía, y puede ser que lo que sigue se abra acá mismo. */
export function leavePass(tab: Store, pass: SamplePass, by: GuideStepId, nowMs = Date.now()): void {
  write(tab, TRAIL, { pass: closed(pass), by, until: nowMs + A_WHILE_MS });
}

/** De qué credencial de ese evento viene esta pestaña, si salió hace un rato. */
export function cameFrom(tab: Store, eventId: string, nowMs = Date.now()): SamplePass | null {
  const trail = read<Trail>(tab, TRAIL);
  return trail?.pass?.eventId === eventId && trail.until > nowMs ? trail.pass : null;
}

/** Esa credencial está a la vista. Si la persona había salido de ella en esta pestaña, con qué botón. Lo anotado se olvida, sea de quien sea. */
export function arrivePass(tab: Store, passId: string, nowMs = Date.now()): GuideStepId | null {
  const trail = read<Trail>(tab, TRAIL);
  tab.removeItem(TRAIL);
  return trail?.pass?.passId === passId && trail.until > nowMs ? trail.by : null;
}

/** La que volvió a abrir el escáner. Vive lo que vive esa página, y no se guarda. */
let reopened: LentPass | null = null;

/** Lo que contesta la credencial cuando se la pide con su clave (app/api/pase/[passId]). */
interface PassAnswer {
  person: { name: string };
  benefits: Array<{ id: string }>;
  live: LiveGrant;
}

/** En el escáner: si esta pestaña viene de una credencial que se cerró al venir, la vuelve a abrir. Si no puede, queda el botón para volver. */
export async function reopenPass(eventId: string): Promise<void> {
  const from = cameFrom(tabStore(), eventId);
  const isOpen = (pass: SamplePass | null) => isLent(pass) && pass.passId === from?.passId;
  if (!from || isOpen(reopened) || isOpen(lastPass(browserStore(), eventId))) return;
  const { passId, accessKey } = from;
  try {
    const { status, data } = await getJson<PassAnswer>(`/api/pase/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}&fuente=base`, REOPEN_MS);
    if (status !== 200 || !data) return;
    reopened = { ...from, name: data.person.name, benefits: data.benefits.map(({ id }) => id), grant: data.live, until: Date.now() + A_WHILE_MS };
  } catch {
    /* sin señal */
  }
}

/** La credencial de quien está mirando: la que trajo esta pestaña o, si no viene de ninguna, la última de este navegador. */
export function knownPass(eventId: string): SamplePass | null {
  const last = lastPass(browserStore(), eventId);
  const own = reopened?.eventId === eventId ? reopened : cameFrom(tabStore(), eventId);
  return own && (isLent(own) || own.passId !== last?.passId) ? own : last;
}

// ---------- Volver, y leerla ----------

export const passHref = ({ passId, accessKey }: SamplePass): string => `/p/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}`;

/**
 * Vuelve a la credencial. Si sigue abierta en otra pestaña, a esta la abrió la guía y alcanza con cerrarla. Si no, o si no se deja
 * cerrar, la credencial ocupa el lugar de esta página, así el Atrás del celular no trae de nuevo un puesto que ya se cerró. Que falta
 * que amanezca lo recuerda una cookie y, donde no las hay, lo dice la dirección.
 */
export function backToPass(pass: SamplePass): void {
  const last = lastPass(browserStore(), pass.eventId);
  const isElsewhere = isLent(last) && last.passId === pass.passId;
  if (isElsewhere) window.close();
  const isFromDoor = read<Trail>(tabStore(), TRAIL)?.by === "door";
  const href = passHref(pass) + (isFromDoor && !keepsCookies() ? `&${NIGHT_QUERY}` : "");
  setTimeout(() => location.replace(href), isElsewhere ? 300 : 0);
}

/** El texto del QR de este instante. `station`: el puesto que cuenta gente, si el escáner lo sabe y la credencial todavía no. */
export async function lentPayload({ grant, accessKey }: Pick<LentPass, "grant" | "accessKey">, station: number | null, nowMs: number): Promise<string> {
  const gate = grant.gate && { ...grant.gate, station: station ?? grant.gate.station };
  const phone = gate ? await certifiedPhone(grant.passId, gate.account, accessKey) : null;
  return currentPayload(grant, gate, phone === "retry" ? null : phone, nowMs);
}
