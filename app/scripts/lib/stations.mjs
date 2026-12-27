// Los puestos de los guiones que hablan con el código del servidor sin pasar por la app (pnpm demo:sponsor y pnpm day): lo que
// registra cada uno al leer una credencial, con el mismo código que corre en los celulares de verdad.
//
// Carga módulos del servidor, que miran el entorno: se importa después de armarlo.
import { nuevaEntrada } from "../../src/lib/cola.ts";
import { withProof } from "../../src/lib/escaner-presencia.ts";
import { bytesToBase64url } from "../../src/lib/qr-codec.ts";
import { verifyQrSignature } from "../../src/lib/qr-verify.ts";
import { loadCredentialUnchecked } from "../../src/server/evento/credencial.ts";
import { certifyPhone, scanGate } from "../../src/server/presencia/puerta.ts";
import { getEventPublicKey } from "../../src/server/qr-keys.ts";
import { shows } from "./door-phones.mjs";

const ACTION = { gate: "checkin", benefit: "redeem", stand: "visit" };

/** El celular de quien asiste, con esa llave y lo que el evento firmó sobre ella. Null si no se puede: queda el QR de siempre. */
export async function certified(repo, passId, key) {
  const answer = await certifyPhone(await repo.getPassView(passId), bytesToBase64url(key.publicKey));
  return answer.ok ? { key, certificate: answer.certificate } : null;
}

/**
 * Lo que registra un puesto al leer esa credencial. `phone` es el celular de la persona y `reader` la llave del que lee: las dos
 * firmas hacen falta solo en la puerta. Con el mismo `clientId`, repetir el guion no la anota dos veces.
 */
export async function readPass(event, station, { passId, clientId, scannerId, phone = null, reader = null }) {
  const { live } = await loadCredentialUnchecked(passId, { chain: false });
  const at = Date.now();
  const qr = await shows({ live, phone }, at);
  const action = ACTION[station.kind];
  const plain = nuevaEntrada({ eventId: event.id, stationId: station.id, action, passId, benefitId: action === "redeem" ? station.id : null, scannerId, qr, at });
  const item = { ...plain, clientId };
  if (action !== "checkin") return item;
  const gate = await scanGate(event.id, { scannerKey: null });
  const { signed } = await verifyQrSignature(qr, await getEventPublicKey(event.id), gate);
  return withProof(item, gate, signed, reader);
}
