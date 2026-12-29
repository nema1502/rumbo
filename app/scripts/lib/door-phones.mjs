// Los celulares de pnpm door y pnpm replay: el de quien asiste y el de la puerta. Son llaves del guion, con el mismo código
// que corre en los de verdad (src/lib).
import { Keypair } from "@stellar/stellar-sdk";
import { nuevaEntrada } from "../../src/lib/cola.ts";
import { decideVerdict } from "../../src/lib/escaner-api.ts";
import { canCount, claimsAnotherPass, rereadPrinted, sponsorNote, withProof } from "../../src/lib/escaner-presencia.ts";
import { currentPayload } from "../../src/lib/qr-celular.ts";
import { importEventKey, verifyQrPayloadInBrowser } from "../../src/lib/qr-verify.ts";

export const phoneKey = (keypair = Keypair.random()) => ({ publicKey: new Uint8Array(keypair.rawPublicKey()), sign: async (message) => new Uint8Array(keypair.sign(Buffer.from(message))) });

/** El QR que muestra el celular de esa persona a esa hora. */
export const shows = (person, at = Date.now()) => currentPayload(person.live, person.live.gate, person.phone, at);

/** El celular de la puerta. `opened` es lo que contestó /api/scan/open; `snapshot`, la última lista que bajó. */
export function doorPhone(opened, { eventId, code, device }) {
  const eventKey = importEventKey(opened.publicKey);
  /** Lo que ya leyó, como lo recuerda su cola. */
  const queue = [];
  const phone = { eventKey, device, snapshot: opened, read };
  /**
   * Mira la firma, decide y anota la lectura con la suya. No usa la red. A quien entró con la impresa lo anota para que cuente, sin otra
   * entrada. `again`: anota también a cualquiera que ya estaba adentro.
   */
  async function read(qr, { again = false } = {}) {
    const { snapshot } = phone;
    const at = Date.now();
    let verification = await verifyQrPayloadInBrowser(qr, eventKey, at, snapshot.gate);
    if (claimsAnotherPass(verification, snapshot, queue)) verification = { ok: false, reason: "bad_signature" };
    const verdict = decideVerdict(verification, snapshot.station, verification.ok ? snapshot.passes.find((p) => p.id === verification.passId) : undefined, undefined);
    const counted = verdict.kind === "already" ? await rereadPrinted({ snapshot, code, scannerId: "door-phone" }, verification, qr, at, device, queue) : null;
    if (counted) {
      queue.push(counted);
      return { verdict, item: counted, note: sponsorNote(snapshot.gate, verification.signed, counted) };
    }
    if (verdict.kind !== "ok" && !(again && verdict.kind === "already")) return { verdict };
    const plain = nuevaEntrada({ eventId, stationId: snapshot.station.id, code, action: "checkin", passId: verification.passId, benefitId: null, scannerId: "door-phone", qr, at });
    const item = await withProof(plain, snapshot.gate, verification.signed, device);
    queue.push(item);
    return { verdict, item, note: sponsorNote(snapshot.gate, verification.signed, item, verdict.via === "printed" && canCount(snapshot.gate, device)) };
  }
  return phone;
}
