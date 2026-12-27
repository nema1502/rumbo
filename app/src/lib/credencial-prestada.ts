// In English: only in the sample event, the open pass lends itself to the scanner of the same browser, so that one person with one
// device can do both sides. The scanner builds the same QR text the pass shows, and reads it like the camera would.
//
// Solo en el evento de muestra: la credencial abierta se presta al escáner de este mismo navegador, para que una persona con un
// solo aparato haga los dos lados. No se copia el texto del QR, que vence a los 20 segundos y en un celular la pestaña de atrás
// queda congelada: se deja lo mismo con lo que la credencial lo arma, y el escáner lo arma en el momento, con la llave que
// este navegador ya tenía. La presta solo la guía (components/evento/GuiaMuestra.tsx), que en otro evento no existe.
import { certifiedPhone, currentPayload } from "./qr-celular.ts";
import type { LiveGrant } from "./qr-live.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEY = "rumbo.muestra.credencial";

export interface LentPass {
  eventId: string;
  /** La clave del enlace de la credencial, para volver a ella. */
  accessKey: string;
  grant: LiveGrant;
}

export function lendPass(store: Store, pass: LentPass): void {
  try {
    store.setItem(KEY, JSON.stringify(pass));
  } catch {
    /* este navegador no guarda nada: queda copiar el código a mano, como siempre */
  }
}

/** La credencial se cerró. Si después se abrió otra, la prestada es esa y no se toca. */
export function takeBackPass(store: Store, passId: string): void {
  try {
    if (JSON.parse(store.getItem(KEY) ?? "null")?.grant?.passId === passId) store.removeItem(KEY);
  } catch {
    /* no había nada que se entienda */
  }
}

/** La credencial de ese evento que está abierta en este navegador, o null. */
export function lentPass(store: Store, eventId: string): LentPass | null {
  try {
    const pass = JSON.parse(store.getItem(KEY) ?? "null") as LentPass | null;
    return pass?.eventId === eventId && pass.grant?.passId ? pass : null;
  } catch {
    return null;
  }
}

/** El texto del QR de este instante. `station`: el puesto que cuenta gente, si el escáner lo sabe y la credencial todavía no. */
export async function lentPayload({ grant, accessKey }: LentPass, station: number | null, nowMs: number): Promise<string> {
  const gate = grant.gate && { ...grant.gate, station: station ?? grant.gate.station };
  const phone = gate ? await certifiedPhone(grant.passId, gate.account, accessKey) : null;
  return currentPayload(grant, gate, phone === "retry" ? null : phone, nowMs);
}
