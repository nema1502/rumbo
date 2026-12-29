// In English: the only thing a sale keeps of whoever paid it is a mark. It is made here, and it goes away here when that person's
// data is erased. The sale, its amount and its transfer stay: what the booth sold does not change.
//
// Lo único que una venta guarda de quien la pagó es una marca, que solo esa credencial puede volver a hacer con el secreto del
// evento. Con ella esa persona, y nadie más, vuelve a abrir su comprobante. Cuando se borran sus datos (retencion/borrar.ts) se va
// la marca y queda la venta: lo que vendió el stand no cambia.
import { createHmac } from "node:crypto";
import type { Db } from "../base/index.ts";
import { findEventQrKeys } from "../qr-keys.ts";
import { chargeTablesReady } from "./tablas.ts";

export const buyerMark = (credentialRoot: Uint8Array, code: string, passId: string): string =>
  createHmac("sha256", credentialRoot).update(`rumbo.cobro.${code}.${passId}`, "utf8").digest("base64url");

/**
 * Olvida quién compró. Con un pase, solo lo suyo: como en ningún lado dice cuáles son sus ventas, se rehace su marca en cada una del
 * evento. Sin pase, lo de todos: a los noventa días vence junto, y alcanza con una sentencia.
 */
export async function forgetBuyers(tx: Db, eventId: string, passId: string | null): Promise<void> {
  if (!(await chargeTablesReady(tx))) return;
  if (passId === null) {
    await tx.run("UPDATE stand_charges SET payer_mark = NULL WHERE event_id = ? AND payer_mark IS NOT NULL", [eventId]);
    return;
  }
  const keys = await findEventQrKeys(eventId, tx);
  if (!keys) return; // Sin las llaves del evento no hay ninguna marca que se pueda rehacer.
  for (const { code, payer_mark } of await tx.all("SELECT code, payer_mark FROM stand_charges WHERE event_id = ? AND payer_mark IS NOT NULL", [eventId])) {
    if (payer_mark === buyerMark(keys.credentialRoot, String(code), passId)) await tx.run("UPDATE stand_charges SET payer_mark = NULL WHERE code = ?", [String(code)]);
  }
}
