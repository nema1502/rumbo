// In English: paying a booth's bill, once. The bill is taken in the database together with the hash of its signed payment,
// before anything is sent. While nobody knows how that payment ended, nobody builds another one.
//
// Pagar la cuenta de un stand, una sola vez. El orden es lo que cuida la plata:
//
//   1. Se arma y se firma el pago, sin mandarlo.
//   2. Se toma la cuenta en la base con el hash de ese pago, de un solo golpe (claimCharge). De dos toques, dos pestañas o
//      dos personas, uno la toma y los demás no mandan nada.
//   3. Recién ahí se manda. Si se corta en cualquier punto, el hash está anotado: quien mire después le pregunta a la red
//      cómo terminó (settle). Entró: está pago. No entró y ya no puede entrar: la cuenta vuelve a esperar.
//
// Quien paga se presenta con una firma de su credencial (lib/cobros/firma.ts), que dice qué cuenta y cuánto.
import { ed25519Verify } from "../../lib/ed25519.ts";
import { lookMessage, payMessage, type PassProof } from "../../lib/cobros/firma.ts";
import { isSettled, phaseOf, type ChargeItem, type ChargePhase } from "../../lib/cobros/reglas.ts";
import { ED25519_SIGNATURE_BYTES, base64urlToBytes, isValidPassId } from "../../lib/qr-codec.ts";
import { getDb } from "../base/index.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { describeForLog } from "../log.ts";
import { credentialSeed, publicKeyFromSeed } from "../qr.ts";
import { getEventQrKeys } from "../qr-keys.ts";
import { getRepo, lockPassForScan, type EventRecord, type Pass } from "../repo.ts";
import { passErased } from "../retencion/schema.ts";
import { UsdcUnavailable, initialTestUsdc } from "../stellar.ts";
import { getStand, type Stand } from "../stands.ts";
import { buyerMark } from "./comprador.ts";
import { buyerBalance, buyerKey, readyStandAccount } from "./cuentas.ts";
import { payAttempts } from "./frenos.ts";
import { STROOPS_PER_CENT, chargeNetwork } from "./red.ts";
import { claimCharge, getCharge, markPaid, markSeen, reopenCharge, type Charge, type SignedPayment } from "./tablas.ts";

// ---------- En qué quedó ----------

/** Un pago tarda unos cinco segundos. Si pasó más que esto, quien lo mandó puede haberse caído: se le pregunta a la red. */
const STUCK_MS = 12_000;
/** Y se le pregunta cada tanto, aunque sean varios los que esperan esa respuesta. */
const ASK_EVERY_MS = 3_000;
/** Cada cuánto se mira la base mientras alguien espera. Con el pago en camino, más seguido: los dos celulares se ponen verdes juntos. */
const lookEvery = (phase: ChargePhase | null): number => (phase === "paying" ? 300 : 600);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Le pregunta a la red cómo terminó el pago de esa cuenta y lo anota. Si todavía puede entrar, la deja como está. */
export async function settle(charge: Charge): Promise<Charge | null> {
  if (!charge.pending) return charge;
  const outcome = await chargeNetwork.outcome(charge.pending);
  if (outcome.state === "pending") return charge;
  if (outcome.state === "paid") await markPaid(charge.code, charge.pending.hash, outcome.at);
  else await reopenCharge(charge.code, charge.pending.hash);
  return getCharge(charge.code);
}

/** Cuándo se le preguntó por última vez a la red por cada pago a medias. */
const asked = new Map<string, number>();

/** La cuenta al día. Si su pago quedó a medias, averigua cómo terminó, y si no llegó a la red manda otra vez el mismo. */
export async function currentCharge(code: string, now = Date.now()): Promise<Charge | null> {
  const charge = await getCharge(code);
  if (!charge?.pending || now - Date.parse(charge.pending.builtAt) < STUCK_MS) {
    asked.delete(code);
    return charge;
  }
  if (now - (asked.get(code) ?? -Infinity) < ASK_EVERY_MS) return charge;
  asked.set(code, now);
  try {
    const settled = await settle(charge);
    if (settled?.pending?.hash === charge.pending.hash) await chargeNetwork.resend(charge.pending);
    return settled;
  } catch (error) {
    // La red no contestó: no se sabe nada nuevo, y la cuenta sigue tomada.
    console.warn(`[cobros] No se pudo averiguar cómo terminó ${charge.pending.hash}: ${describeForLog(error)}`);
    return charge;
  }
}

/** Lo que se le dice a cualquiera que tenga el código: ni cuánto es ni quién la paga. */
export interface PhaseNow {
  phase: ChargePhase;
  expiresAt: string;
  /** A qué hora se pagó: los dos sellos dicen la misma, aunque un celular tenga mal la hora. */
  paidAt: string | null;
}

/** Espera a que la cuenta cambie de fase, hasta `ms`. Un pedido que espera reemplaza a veinte que preguntan. Null: no existe. */
export async function waitForChange(code: string, from: ChargePhase | null, ms: number, signal?: AbortSignal): Promise<PhaseNow | null> {
  for (const until = Date.now() + ms; ; await sleep(lookEvery(from))) {
    const charge = await currentCharge(code);
    if (!charge) return null;
    const phase = phaseOf(charge);
    if (phase !== from || isSettled(phase) || Date.now() >= until || signal?.aborted) return { phase, expiresAt: charge.expiresAt, paidAt: charge.paidAt };
  }
}

// ---------- Quién paga ----------

interface Buyer {
  pass: Pass;
  /** Lo que queda anotado en la cuenta si la paga, en lugar de quién es (comprador.ts). */
  mark: string;
}

/** Quien firmó el mensaje con una credencial de ese evento, o null. No dice por qué no: a quien prueba no se le explica. */
async function provenBuyer({ code, eventId }: Charge, proof: PassProof, message: Uint8Array): Promise<Buyer | null> {
  if (!isValidPassId(proof.passId)) return null;
  let signature: Uint8Array;
  try {
    signature = base64urlToBytes(proof.signature);
  } catch {
    return null;
  }
  if (signature.length !== ED25519_SIGNATURE_BYTES) return null;
  const pass = await getRepo().getPass(proof.passId);
  if (!pass || pass.eventId !== eventId || pass.status === "pending" || pass.revokedAt) return null;
  const keys = await getEventQrKeys(eventId);
  if (!(await ed25519Verify(publicKeyFromSeed(credentialSeed(pass.id, keys)), message, signature))) return null;
  // Con los datos de su persona ya borrados no compra más: dejaría una marca nueva que nadie volvería a borrar.
  if (await passErased(getDb(), pass.id)) return null;
  return { pass, mark: buyerMark(keys.credentialRoot, code, pass.id) };
}

/**
 * Toma la cuenta para esa credencial. En el mismo turno que la baja y que el borrado de datos: lo que llegó antes vale, y si fue
 * alguno de esos dos, con esa credencial ya no se paga.
 */
const claim = (charge: Charge, { pass, mark }: Buyer, tx: SignedPayment): Promise<boolean> =>
  getDb().transaction(async (db) => (await lockPassForScan(db, pass.id)) === "allowed" && !(await passErased(db, pass.id)) && claimCharge(db, charge.code, mark, tx));

const centsIn = (stroops: bigint): number => Number(stroops / STROOPS_PER_CENT);

/** El comprobante. Lo recibe solo quien pagó: a los demás se les dice que la cuenta está paga, y nada más. */
export interface Receipt {
  code: string;
  stand: Pick<Stand, "name" | "logoUrl">;
  event: Pick<EventRecord, "name" | "timezone">;
  items: ChargeItem[];
  cents: number;
  paidAt: string;
  /** La transferencia, en el explorador público. */
  url: string;
  /** Lo que le queda, en centavos. Null si la red no contestó. */
  balance: number | null;
}

async function receiptFor(charge: Charge, { pass, mark }: Buyer): Promise<Receipt | null> {
  if (charge.status !== "paid" || charge.payerMark !== mark || !charge.txHash) return null;
  const [stand, event, balance] = await Promise.all([getStand(charge.standId), getRepo().getEventById(charge.eventId), buyerBalance(pass).catch(() => null)]);
  if (!stand || !event) return null;
  return {
    code: charge.code,
    stand: { name: stand.name, logoUrl: stand.logoUrl },
    event: { name: event.name, timezone: event.timezone },
    items: charge.items,
    cents: charge.cents,
    paidAt: charge.paidAt ?? charge.createdAt,
    url: explorerUrl(reportNetwork(), "tx", charge.txHash),
    balance: balance === null ? null : centsIn(balance),
  };
}

export interface Look {
  phase: ChargePhase;
  /** Con cuál de las credenciales de este celular se paga. Null: ninguna es de este evento, o son varias y falta elegir. */
  passId: string | null;
  /** Las de este evento, si no se sabe cuál paga. Con más de una lo dice la persona: nunca se adivina de quién sale la plata. */
  choose: string[];
  /** Esa credencial es la que la está pagando, o la que la pagó. */
  mine: boolean;
  /** Ya se borraron los datos de quien la pagó: de nadie se puede decir que no fue. */
  forgotten?: true;
  /** Lo que tiene esa credencial para gastar, en centavos. Null: la red no contestó. */
  balance: number | null;
  /** Lo que se le carga con el mismo toque para que le alcance, en centavos. */
  topUp: number;
  receipt: Receipt | null;
}

/** Cuántas credenciales se prueban de una vez. El celular manda primero las de este evento (este-celular.ts, eventFirst). */
const MAX_PROOFS = 12;

/** Lo que ve quien leyó el QR: si puede pagar desde este celular y cuánto tiene. Le avisa al stand que la están mirando. */
export async function lookAtCharge(code: string, proofs: readonly PassProof[]): Promise<Look | null> {
  const charge = await currentCharge(code);
  if (!charge) return null;
  const isTaken = charge.status === "paying" || charge.status === "paid";
  const nobody: Look = { phase: phaseOf(charge), passId: null, choose: [], mine: false, ...(isTaken && charge.payerMark === null ? { forgotten: true } : {}), balance: null, topUp: 0, receipt: null };
  const proven = await Promise.all(proofs.slice(0, MAX_PROOFS).map((proof) => provenBuyer(charge, proof, lookMessage(code, proof.passId))));
  // Una misma credencial puede estar guardada dos veces: se cuenta una.
  const here = [...new Map(proven.flatMap((buyer) => (buyer ? [[buyer.pass.id, buyer] as const] : []))).values()];
  if (here.length > 0 && nobody.phase === "open") await markSeen(code, true);
  // En un mismo celular puede haber dos credenciales del evento: si una de ellas la pagó, es esa la que se muestra.
  const buyer = here.find(({ mark }) => mark === charge.payerMark) ?? (here.length === 1 ? here[0] : undefined);
  if (!buyer) return { ...nobody, choose: here.map(({ pass }) => pass.id) };
  const look: Look = { ...nobody, passId: buyer.pass.id, mine: charge.payerMark === buyer.mark };
  const receipt = await receiptFor(charge, buyer);
  if (receipt) return { ...look, balance: receipt.balance, receipt };
  try {
    const balance = centsIn((await buyerBalance(buyer.pass)) ?? 0n);
    const missing = charge.cents - balance;
    return { ...look, balance, topUp: missing > 0 ? Math.max(missing, Math.round(initialTestUsdc() * 100)) : 0 };
  } catch {
    return look; // Que no se pueda leer el saldo no frena a nadie: al pagar se vuelve a mirar.
  }
}

/** Quien la miraba dijo que no: el stand deja de esperar a esa persona, y el QR sirve para otra. */
export async function declineCharge(code: string, proof: PassProof): Promise<void> {
  const charge = await getCharge(code);
  if (charge && (await provenBuyer(charge, proof, lookMessage(code, proof.passId)))) await markSeen(code, false);
}

// ---------- Pagar ----------

/**
 * no_pass: la firma no es de una credencial de este evento.   taken: la pagó, o la está pagando, otra persona.
 * pending: salió y todavía no se sabe cómo terminó: se vuelve a preguntar, nunca se manda otra.
 * network, no_usdc: no se cobró nada.   blocked: demasiados intentos seguidos.
 */
export type PayError = "not_found" | "no_pass" | "taken" | "expired" | "cancelled" | "pending" | "network" | "no_usdc" | "blocked";
export type PayResult = { ok: true; receipt: Receipt } | { ok: false; error: PayError };

/** Un pago que la red rechazó de verdad (el precio se movió, dos compras a la vez) se arma de nuevo, hasta estas veces. */
const ATTEMPTS = 3;
/** Lo que se espera a un pago que ya mandó otro pedido de la misma persona: lo que vale una transacción, y algo más. */
const FOLLOW_MS = 75_000;

const no = (error: PayError): PayResult => ({ ok: false, error });

/** Paga la cuenta con lo que tiene esa credencial. Se puede pedir las veces que haga falta: se cobra una sola. */
export async function payCharge(code: string, proof: PassProof): Promise<PayResult> {
  const first = await currentCharge(code);
  if (!first) return no("not_found");
  const buyer = await provenBuyer(first, proof, payMessage(code, first.cents, proof.passId));
  if (!buyer) return no("no_pass");

  let sends = 0;
  for (;;) {
    const charge = await currentCharge(code);
    if (!charge) return no("not_found");
    const phase = phaseOf(charge);
    if (phase === "cancelled" || phase === "expired") return no(phase);
    if (phase === "paid" || phase === "paying") {
      // Sin marca, justo se borraron los datos de quien la pagó: puede ser esta misma persona, y no se le dice que fue otra.
      if (charge.payerMark !== buyer.mark) return no(charge.payerMark === null ? "pending" : "taken");
      if (phase === "paid") {
        const receipt = await receiptFor(charge, buyer);
        return receipt ? { ok: true, receipt } : no("not_found");
      }
      // Otro toque, u otra pestaña, ya lo mandó: se espera ese.
      if ((await waitForChange(code, "paying", FOLLOW_MS))?.phase === "paying") return no("pending");
      continue;
    }
    if (sends++ >= ATTEMPTS) return no("network");
    if ((await payAttempts().take(buyer.pass.id)) > 0) return no("blocked");
    const failure = await send(charge, buyer);
    if (failure) return no(failure);
  }
}

/** Arma el pago, toma la cuenta y lo manda. Devuelve un error, o null para volver a mirar en qué quedó la cuenta. */
async function send(charge: Charge, buyer: Buyer): Promise<PayError | null> {
  const { pass, mark } = buyer;
  let hash: string | null = null;
  try {
    const [payer, destination] = await Promise.all([buyerKey(pass), readyStandAccount(charge.standId)]);
    const entered = await chargeNetwork.pay({ payer, destination, cents: charge.cents }, (tx) => {
      ({ hash } = tx);
      return claim(charge, buyer, tx);
    });
    if (entered && hash) await markPaid(charge.code, hash, new Date().toISOString());
    return null;
  } catch (error) {
    console.warn(`[cobros] El pago de ${charge.code} no terminó bien: ${describeForLog(error)}`);
    let after: Charge | null;
    try {
      after = await getCharge(charge.code);
      after = after && (await settle(after));
    } catch {
      return "pending"; // Ni la base ni la red contestan: no se puede decir que no se cobró.
    }
    if (after?.pending) return after.payerMark === mark ? "pending" : null;
    // Sigue esperando, y con esa transacción ya no pasa nada: se arma otra. Si no se llegó a armar, el motivo es otro.
    if (after?.status !== "open" || hash) return null;
    return error instanceof UsdcUnavailable && error.reason !== "network" ? "no_usdc" : "network";
  }
}
