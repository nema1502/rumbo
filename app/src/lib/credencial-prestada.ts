// In English: only in the sample event, the open pass lends itself to the scanner of the same browser, so that one person with one
// device can do both sides. The scanner builds the same QR text the pass shows, and reads it like the camera would.
//
// Solo en el evento de muestra: la credencial abierta se presta al escáner de este mismo navegador, para que una persona con un
// solo aparato haga los dos lados. No se copia el texto del QR, que vence a los 20 segundos y en un celular la pestaña de atrás
// queda congelada: se deja lo mismo con lo que la credencial lo arma, y el escáner lo arma en el momento, con la llave que
// este navegador ya tenía. La presta solo el recorrido del evento de muestra (components/pass/useSampleTour.ts), que en otro no existe.
import { certifiedPhone, currentPayload } from "./qr-celular.ts";
import type { LiveGrant } from "./qr-live.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEY = "rumbo.muestra.credencial";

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
}
export type LentPass = SamplePass & { grant: LiveGrant };

function read(store: Store): SamplePass | null {
  try {
    const pass = JSON.parse(store.getItem(KEY) ?? "null") as SamplePass | null;
    return pass?.passId ? pass : null;
  } catch {
    return null;
  }
}

export function lendPass(store: Store, pass: LentPass): void {
  try {
    store.setItem(KEY, JSON.stringify(pass));
  } catch {
    /* este navegador no guarda nada: queda copiar el código a mano, como siempre */
  }
}

/** La credencial se cerró: ya no se puede leer, y queda cómo volver a ella. Si después se abrió otra, no se toca. */
export function takeBackPass(store: Store, passId: string): void {
  const pass = read(store);
  if (pass?.passId !== passId) return;
  const { grant: _, ...rest } = pass;
  try {
    store.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* no se pudo guardar cuando se prestó, y tampoco ahora */
  }
}

/** La última credencial de ese evento en este navegador, abierta o no, o null. */
export function lastPass(store: Store, eventId: string): SamplePass | null {
  const pass = read(store);
  return pass?.eventId === eventId ? pass : null;
}

export const isLent = (pass: SamplePass | null): pass is LentPass => Boolean(pass?.grant);

export const passHref = ({ passId, accessKey }: SamplePass): string => `/p/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}`;

/** Vuelve a la credencial. A esta pestaña la abrió la guía: al cerrarla queda la credencial. Si no se puede, se va a ella desde acá. */
export function backToPass(pass: SamplePass): void {
  if (isLent(pass)) window.close();
  setTimeout(() => location.assign(passHref(pass)), isLent(pass) ? 300 : 0);
}

/** El texto del QR de este instante. `station`: el puesto que cuenta gente, si el escáner lo sabe y la credencial todavía no. */
export async function lentPayload({ grant, accessKey }: Pick<LentPass, "grant" | "accessKey">, station: number | null, nowMs: number): Promise<string> {
  const gate = grant.gate && { ...grant.gate, station: station ?? grant.gate.station };
  const phone = gate ? await certifiedPhone(grant.passId, gate.account, accessKey) : null;
  return currentPayload(grant, gate, phone === "retry" ? null : phone, nowMs);
}
