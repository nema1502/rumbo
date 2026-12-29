// In English: only in the sample event, the open pass lends itself to the scanner of the same browser, so that one person with one
// device can do both sides. The scanner builds the same QR text the pass shows, and reads it like the camera would. The link that opens
// the scanner says which pass it comes from, so if that pass was closed on the way, as in the browsers with one tab that come inside
// other apps, the scanner opens it again with its own key.
//
// Solo en el evento de muestra: la credencial abierta se presta al escáner de este mismo navegador, para que una persona con un
// solo aparato haga los dos lados. No se copia el texto del QR, que vence a los 20 segundos y en un celular la pestaña de atrás
// queda congelada: se deja lo mismo con lo que la credencial lo arma, y el escáner lo arma en el momento, con la llave que
// este navegador ya tenía. La presta solo el recorrido del evento de muestra (components/pass/useSampleTour.ts), que en otro no existe.
//
// Con una sola pestaña (el navegador que traen adentro otras apps), abrir el escáner cierra la credencial, y lo prestado se va con
// ella. Con dos, la que quedó tapada puede estar dormida, y lo prestado vence. En los dos casos el escáner la vuelve a abrir, como la
// abriría su enlace, porque el que lo trajo dice de cuál viene (lib/station-code.ts). La tiene en la memoria de esa página, y no la guarda.
import { browserStore, keepsCookies, nextPage, tabStore, type Store } from "./browser-store.ts";
import type { GuideStepId } from "./guia-muestra.ts";
import { getJson } from "./http.ts";
import { lightCookie, NIGHT_QUERY } from "./luz-credencial.ts";
import { certifiedPhone, currentPayload } from "./qr-celular.ts";
import type { LiveGrant } from "./qr-live.ts";
import type { PassLink } from "./station-code.ts";

/** En el navegador, la última credencial de muestra. En la pestaña, de cuál viene. */
const LAST = "rumbo.muestra.credencial";
const TRAIL = "rumbo.muestra.viene";
/** Una vuelta por la puerta y la mesa, con tiempo de sobra. */
const A_WHILE_MS = 15 * 60_000;
/** Cada cuánto la credencial abierta renueva lo prestado, también tapada. */
export const RENEW_MS = A_WHILE_MS / 3;
const REOPEN_MS = 8_000;

/** Una credencial de muestra de este navegador. De la que se conoce solo por su enlace, el nombre y lo que trae se saben al abrirla. */
export interface SamplePass extends PassLink {
  eventId: string;
  /** El nombre inventado con el que entró. */
  name?: string;
  /** El personaje que armó, si armó uno: por la puerta llega vestida como quedó. */
  character?: string | null;
  /** Lo que trae su entrada: a las otras mesas no tiene a qué ir. */
  benefits?: string[];
  /** Con lo que se arma su QR. Está solo mientras la credencial está abierta. */
  grant?: LiveGrant;
  /** Hasta cuándo está prestada, si nadie la vuelve a prestar: un navegador que se cierra de golpe no avisa. */
  until?: number;
}
export type LentPass = SamplePass & { name: string; benefits: string[]; grant: LiveGrant };

/** De qué credencial viene una página, y con qué botón de la guía. */
interface Trail {
  pass: SamplePass;
  by: GuideStepId;
}

function read<Saved>(store: Store | null, key: string): Saved | null {
  try {
    return JSON.parse(store?.getItem(key) ?? "null") as Saved | null;
  } catch {
    return null;
  }
}

function write(store: Store | null, key: string, value: object): void {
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

/** Sigue abierta, aunque nadie la mire. Si después se abrió otra, la prestada es esa. */
export function renewPass(store: Store | null, pass: LentPass, nowMs = Date.now()): void {
  if (read<SamplePass>(store, LAST)?.passId === pass.passId) lendPass(store, pass, nowMs);
}

/** La credencial se cerró: ya no se puede leer, y queda cómo volver a ella. Si después se abrió otra, no se toca. */
export function takeBackPass(store: Store | null, passId: string): void {
  const pass = read<SamplePass>(store, LAST);
  if (pass?.passId === passId) write(store, LAST, closed(pass));
}

/** La última credencial de ese evento en este navegador, abierta o no, o null. */
export function lastPass(store: Store | null, eventId: string, nowMs = Date.now()): SamplePass | null {
  let pass = read<SamplePass>(store, LAST);
  if (!pass?.passId) return null;
  // Se cerró sin avisar: lo que sirve para armar su QR se borra apenas alguien mira, aunque sea desde otro evento de muestra.
  if (pass.grant && !isLent(pass, nowMs)) {
    pass = closed(pass);
    write(store, LAST, pass);
  }
  return pass.eventId === eventId ? pass : null;
}

// ---------- Para esta misma pestaña ----------

/**
 * De dónde viene esta página. Lo anotado en la pestaña vence, y donde no se guarda nada se lee una sola vez; esto dura lo que dura la
 * página, y acá la credencial puede estar abierta: es la que volvió a abrir el escáner.
 */
let trail: Trail | null = null;

const note = (store: Store | null, { pass, by }: Trail): void => write(store, TRAIL, { pass: closed(pass), by, until: Date.now() + A_WHILE_MS });

function noted(): Trail | null {
  const found = read<Trail & { until: number }>(nextPage(), TRAIL);
  return found?.pass && found.until > Date.now() ? { pass: found.pass, by: found.by } : null;
}

/** La persona sale de su credencial hacia una página que también tiene cómo volver, y puede ser que se abra acá mismo. */
export const leavePass = (pass: SamplePass, by: GuideStepId): void => note(nextPage(), { pass, by });

/** Esa credencial está a la vista. Si la persona había salido de ella en esta pestaña, con qué botón. Lo anotado se olvida, sea de quien sea. */
export function arrivePass(passId: string): GuideStepId | null {
  const from = noted();
  trail = null;
  nextPage().removeItem(TRAIL);
  return from?.pass.passId === passId ? from.by : null;
}

/** La credencial de ese evento de la que viene esta página. */
function cameFrom(eventId: string): SamplePass | null {
  trail ??= noted();
  return trail?.pass.eventId === eventId ? trail.pass : null;
}

/** La credencial de quien está mirando: la que trajo esta pestaña o, si no viene de ninguna, la última de este navegador. */
export function knownPass(eventId: string): SamplePass | null {
  const last = lastPass(browserStore(), eventId);
  const own = cameFrom(eventId);
  return own && (isLent(own) || own.passId !== last?.passId) ? own : last;
}

/** Lo que contesta la credencial cuando se la pide con su clave (app/api/pase/[passId]). */
interface PassAnswer {
  person: { name: string; character?: string };
  benefits: Array<{ id: string }>;
  live: LiveGrant;
}

async function ask({ passId, accessKey }: PassLink): Promise<void> {
  try {
    const { status, data } = await getJson<PassAnswer>(`/api/pase/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}&fuente=base`, REOPEN_MS);
    if (status !== 200 || !data || trail?.pass.passId !== passId) return;
    trail.pass = { ...trail.pass, name: data.person.name, character: data.person.character, benefits: data.benefits.map(({ id }) => id), grant: data.live, until: Date.now() + A_WHILE_MS };
    note(tabStore(), trail);
  } catch {
    /* sin señal */
  }
}

let asking: Promise<void> | null = null;

/**
 * En el escáner: que la credencial de la que viene esté abierta. Si no se la puede leer, porque se cerró al venir o porque venció lo
 * prestado, se la vuelve a pedir al servidor. Si no contesta, queda el botón para volver. `link`: lo que decía el enlace que lo abrió.
 */
export async function reopenPass(eventId: string, link: (PassLink & { by: "door" | "table" }) | null = null): Promise<void> {
  if (link) {
    const { by, ...pass } = link;
    trail = { pass: { ...pass, eventId }, by };
    note(tabStore(), trail);
    // Si salió antes de que la credencial despierte, nadie anotó que era de noche, y al volver no se la vería amanecer.
    if (by === "door") document.cookie = lightCookie(pass.passId, false);
  }
  const from = cameFrom(eventId);
  if (!from || isLent(knownPass(eventId))) return;
  asking ??= ask(from).finally(() => (asking = null));
  await asking;
}

// ---------- Volver, y leerla ----------

export const passHref = ({ passId, accessKey }: PassLink): string => `/p/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}`;

/**
 * Vuelve a la credencial. Si sigue abierta en otra pestaña, a esta la abrió la guía y alcanza con cerrarla. Si no, o si no se deja
 * cerrar, la credencial ocupa el lugar de esta página, así el Atrás del celular no trae de nuevo un puesto que ya se cerró. Que falta
 * que amanezca lo recuerda una cookie y, donde no las hay, lo dice la dirección. Que vio el informe queda anotado para ella.
 */
export function backToPass(pass: SamplePass): void {
  const last = lastPass(browserStore(), pass.eventId);
  const isElsewhere = isLent(last) && last.passId === pass.passId;
  if (isElsewhere) window.close();
  const by = trail?.pass.passId === pass.passId ? trail.by : null;
  if (by === "report") leavePass(pass, by);
  const href = passHref(pass) + (by === "door" && !keepsCookies() ? `&${NIGHT_QUERY}` : "");
  setTimeout(() => location.replace(href), isElsewhere ? 300 : 0);
}

/** El texto del QR de este instante. `station`: el puesto que cuenta gente, si el escáner lo sabe y la credencial todavía no. */
export async function lentPayload({ grant, accessKey }: Pick<LentPass, "grant" | "accessKey">, station: number | null, nowMs: number): Promise<string> {
  const gate = grant.gate && { ...grant.gate, station: station ?? grant.gate.station };
  const phone = gate ? await certifiedPhone(grant.passId, gate.account, accessKey) : null;
  return currentPayload(grant, gate, phone === "retry" ? null : phone, nowMs);
}
