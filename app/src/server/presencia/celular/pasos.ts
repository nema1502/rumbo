// In English: the steps of a sponsor whose key lives on their phone. The server says what is left to sign, checks what comes back and
// sends it. Every transaction is written down before it goes out, so a cut never deposits twice or loses the station.
//
// Los pasos de quien auspicia con su celular: que su cuenta exista y tenga el USDC, abrir su puesto, y poner la plata. El servidor
// dice qué falta firmar (nextToSign), comprueba lo que vuelve y lo manda (sendSigned). La llave no la tiene: sin esa firma no hay paso.
//
// Por qué no se deposita dos veces aunque se recargue, se corte la red o haya dos pestañas:
//   - Va de a un pedido por persona (inTurn). Una transacción anotada y sin respuesta se averigua, y hasta saber cómo terminó no
//     sale otra.
//   - Cada autorización lleva un número que la red acepta una sola vez, y mientras valga se vuelve a dar la misma.
//   - El USDC se da una vez por auspicio: un segundo depósito no tendría con qué.
import { randomBytes } from "node:crypto";
import { ed25519Verify } from "../../../lib/ed25519.ts";
import { addressBytes } from "../../../lib/presencia-mensajes.ts";
import { parseDeviceSignature } from "../../../lib/presencia-lectura.ts";
import { askForCall, askForMoney, askForPhone, moneyOnceOf, onceOf, payloadOf, totalOf, withSignature, type MoneyOnce, type Once } from "../../../lib/sponsor/signing.ts";
import type { Deal, KeyTerm, SignRequest, Signed } from "../../../lib/sponsor/types.ts";
import { BUSY, tryExclusive } from "../../compartido.ts";
import { NETWORK_PASSPHRASE, SubmissionRejected, TX_TIMEOUT_SECONDS, fromStroops, getTestAsset, type SubmitHooks } from "../../stellar.ts";
import { getEventGate, savePhonePool, setScannerTerm } from "../tablas.ts";
import { ensureStock, payerAddress } from "./fondo.ts";
import { payerKey } from "./llaves.ts";
import { phoneNetwork } from "./red.ts";
import { Refused } from "./respuesta.ts";
import { getSponsorRow, markDone, markSent, markSponsor, saveRequest, stepsOf, type SponsorStep, type TakenSponsor, type Terms } from "./tablas.ts";

/** Cuánto vale lo que se da a firmar: unos cinco minutos. Lo firma el celular en el momento. */
const VALID_LEDGERS = 60;
/** Con menos que esto por delante se pide de nuevo: firmar y mandar tiene que entrar holgado. */
const LEDGERS_LEFT = 12;
const MONEY_VALID_S = 75;
const MONEY_LEFT_S = 25;
/** Pasado esto, una transacción que la red no conoce ya no va a entrar. */
const SETTLE_MS = (Math.max(MONEY_VALID_S, TX_TIMEOUT_SECONDS) + 15) * 1000;
const ASK_AGAIN_MS = 1_500;

const seconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);
const isoOf = (at: number): string => new Date(at * 1000).toISOString();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** El paso en que se autoriza o se retira ese celular. */
export const phoneStep = (key: string): string => `phone:${key}`;

/** De a un pedido por vez para esa persona: el segundo se entera de que hay otro y vuelve a preguntar. */
export async function inTurn<T>(sponsorId: string, work: () => Promise<T>): Promise<T> {
  const result = await tryExclusive(`sponsor:${sponsorId}`, work);
  if (result === BUSY) throw new Refused("busy");
  return result;
}

/** El trato de ese auspicio, como lo muestra la pantalla. Null si el evento no tiene la puerta. */
export async function dealOf(eventId: string, { perPerson, maxPeople, advance }: Terms): Promise<Deal | null> {
  const gate = await getEventGate(eventId);
  if (!gate?.contractId || !gate.poolContract || !gate.closesAt) return null;
  const { code, issuer } = getTestAsset();
  return {
    network: NETWORK_PASSPHRASE,
    gate: gate.contractId,
    pool: gate.poolContract,
    asset: { code, issuer },
    perPerson: String(fromStroops(perPerson)),
    maxPeople,
    advance: String(fromStroops(advance)),
    closesAt: seconds(gate.closesAt),
  };
}

// ---------- Averiguar cómo terminó lo que se mandó ----------

type Sent = { request: SignRequest; hash: string; value: unknown };

/** Lo que deja un paso que la red ya confirmó. Repetirlo no cambia nada. */
async function finish(sponsor: TakenSponsor, name: string, { request, hash, value }: Sent): Promise<void> {
  const isReal = sponsor.kind === "event";
  if (request.step === "station") await markSponsor(sponsor.id, { station: Number(value) });
  if (request.step === "deposit") {
    const openedAt = new Date().toISOString();
    if (isReal) await savePhonePool({ ...sponsor, sponsor: sponsor.account, station: sponsor.station as number, openTx: hash, poolId: Number(value), createdAt: openedAt });
    await markSponsor(sponsor.id, { poolId: Number(value), openedAt });
  }
  if (request.step === "phone" && isReal) {
    const { key, from, until } = request.term;
    // En la red deja de contar un momento después: no acepta una hora que ya pasó. Acá, desde ahora.
    await setScannerTerm(sponsor.eventId, key, { from: isoOf(from), until: request.counts ? isoOf(until) : new Date().toISOString(), txHash: hash });
  }
  await markDone(sponsor.id, name);
}

async function settle(sponsor: TakenSponsor, name: string, request: SignRequest, hash: string, sentAt: string): Promise<void> {
  for (;;) {
    const outcome = await phoneNetwork().outcome(hash);
    if (outcome.status === "success") return finish(sponsor, name, { request, hash, value: outcome.value });
    if (outcome.status === "failed" || Date.now() > Date.parse(sentAt) + SETTLE_MS) return markSent(sponsor.id, name, null);
    await sleep(ASK_AGAIN_MS);
  }
}

/** Cómo está de verdad: antes de pedir o mandar nada se averigua lo que quedó sin respuesta. */
async function catchUp(sponsor: TakenSponsor): Promise<{ sponsor: TakenSponsor; steps: Map<string, SponsorStep> }> {
  const now = async () => {
    const [row, steps] = await Promise.all([getSponsorRow(sponsor.id), stepsOf(sponsor.id)]);
    return { sponsor: (row ?? sponsor) as TakenSponsor, steps };
  };
  const found = await now();
  const unanswered = [...found.steps].flatMap(([name, { request, txHash, sentAt, doneAt }]) => (request && txHash && sentAt && !doneAt ? [settle(found.sponsor, name, request, txHash, sentAt)] : []));
  if (unanswered.length === 0) return found;
  await Promise.all(unanswered);
  return now();
}

// ---------- Lo que falta firmar ----------

const newNonce = (): bigint => randomBytes(8).readBigInt64BE();

/** Lo que ya se había pedido para ese paso, si todavía vale y dice lo mismo. Si no, uno nuevo, que queda anotado. */
async function ask(sponsorId: string, name: string, before: SignRequest | null | undefined, latest: number, build: (once: Once) => Extract<SignRequest, { entry: string }>): Promise<SignRequest> {
  if (before && before.step !== "money") {
    const once = onceOf(before);
    if (once.validUntil - latest >= LEDGERS_LEFT && build(once).entry === before.entry) return before;
  }
  const request = build({ nonce: newNonce(), validUntil: latest + VALID_LEDGERS });
  await saveRequest(sponsorId, name, request);
  return request;
}

/** Que acepte y reciba su USDC. Null si ya lo tiene. Crea la cuenta si todavía no está en la red. */
async function askMoney(sponsor: TakenSponsor, deal: Deal, before: SignRequest | null | undefined): Promise<SignRequest | null> {
  const chain = phoneNetwork();
  const total = totalOf(deal);
  const [own, payer] = await chain.wallets([sponsor.account, payerAddress()]);
  if (own!.usdc !== null && own!.usdc >= total) {
    await markDone(sponsor.id, "money");
    return null;
  }
  const create = async () => {
    const { hash, sequence } = await chain.createAccount(sponsor.account);
    await markSent(sponsor.id, "account", hash);
    return sequence;
  };
  const [sequence] = await Promise.all([own!.exists ? own!.sequence : create(), ensureStock(total, payer!.usdc ?? 0n)]);
  const now = Math.floor(Date.now() / 1000);
  const build = (maxTime: string) => askForMoney({ deal, account: sponsor.account, station: null }, { sequence: String(sequence), maxTime, payer: payerAddress() } satisfies MoneyOnce);
  if (before?.step === "money") {
    const { maxTime } = moneyOnceOf(before);
    if (Number(maxTime) - now >= MONEY_LEFT_S && build(maxTime).transaction === before.transaction) return before;
  }
  const request = build(String(now + MONEY_VALID_S));
  await saveRequest(sponsor.id, "money", request);
  return request;
}

/**
 * Lo que tiene que firmar ahora el celular, de a dos pasos como mucho: los que no dependen uno del otro van juntos, y así son tres
 * cierres de la red hasta que la plata está puesta. Vacío: ya está. Se llama con el turno de esa persona.
 */
export async function nextToSign(from: TakenSponsor, deal: Deal): Promise<SignRequest[]> {
  const { sponsor, steps } = await catchUp(from);
  const isDone = (name: string) => Boolean(steps.get(name)?.doneAt);
  const own = { deal, account: sponsor.account, station: sponsor.station };
  if (sponsor.poolId === null && deal.closesAt * 1000 <= Date.now()) throw new Refused("closed");
  let known: Promise<number> | null = null;
  const latest = () => (known ??= phoneNetwork().latestLedger());

  const first = await Promise.all([
    isDone("money") || sponsor.poolId !== null ? null : askMoney(sponsor, deal, steps.get("money")?.request),
    sponsor.station === null ? latest().then((ledger) => ask(sponsor.id, "station", steps.get("station")?.request, ledger, (once) => askForCall("station", own, once))) : null,
  ]);
  const together = first.filter((request) => request !== null);
  if (together.length > 0) return together;

  const requests: SignRequest[] = [];
  const reader = sponsor.readerKey;
  if (reader && !isDone(phoneStep(reader))) requests.push(await askPhone(sponsor, deal, steps, { key: reader, from: Math.floor(Date.now() / 1000) - 60, until: deal.closesAt }, true, await latest()));
  if (sponsor.poolId === null) requests.push(await ask(sponsor.id, "deposit", steps.get("deposit")?.request, await latest(), (once) => askForCall("deposit", own, once)));
  return requests;
}

/** El pedido de que un celular cuente, o deje de contar. Con uno a medias para lo mismo, se sigue con esas horas. */
async function askPhone(sponsor: TakenSponsor, deal: Deal, steps: Map<string, SponsorStep>, term: KeyTerm, counts: boolean, latest: number): Promise<SignRequest> {
  const name = phoneStep(term.key);
  const step = steps.get(name);
  const before = step?.request?.step === "phone" && !step.doneAt && step.request.term.until === term.until ? step.request : null;
  return ask(sponsor.id, name, before, latest, (once) => askForPhone({ deal, account: sponsor.account, station: sponsor.station }, before?.term ?? term, counts, once));
}

/** Para quien auspicia un evento de verdad: que ese celular de la puerta cuente, o deje de contar. */
export async function askAboutPhone(from: TakenSponsor, deal: Deal, term: KeyTerm, counts: boolean): Promise<SignRequest> {
  const { sponsor, steps } = await catchUp(from);
  return askPhone(sponsor, deal, steps, term, counts, await phoneNetwork().latestLedger());
}

// ---------- Mandar lo firmado ----------

/**
 * Manda lo que firmó el celular, si es lo que se le dio a firmar y la firma es de su cuenta. Lo que ya se hizo se saltea: puede haber
 * llegado desde otra pestaña. Si algo no entró, lanza por qué, y nextToSign lo vuelve a pedir. Se llama con el turno de esa persona.
 */
export async function sendSigned(from: TakenSponsor, deal: Deal, signed: unknown): Promise<void> {
  if (!isSigned(signed)) throw new Refused("bad_request");
  const { sponsor, steps } = await catchUp(from);
  const results = await Promise.allSettled(signed.map((one) => sendOne(sponsor, deal, steps, one)));
  for (const result of results) if (result.status === "rejected") throw result.reason;
}

/** Son dos como mucho: los que nextToSign pide juntos. */
const isSigned = (raw: unknown): raw is Signed[] => Array.isArray(raw) && raw.length <= 2 && raw.every((one) => typeof one === "object" && one !== null);

async function sendOne(sponsor: TakenSponsor, deal: Deal, steps: Map<string, SponsorStep>, { step, key, signature: text }: Signed): Promise<void> {
  const name = step === "phone" ? phoneStep(String(key)) : step;
  const request = steps.get(name)?.request;
  if (!request || steps.get(name)?.doneAt) return;
  const signature = parseDeviceSignature(text);
  if (!signature || !(await ed25519Verify(addressBytes(sponsor.account), payloadOf(request), signature))) throw new Refused("signature");
  let hash = "";
  const hooks: SubmitHooks = {
    onSubmitted: (sent) => markSent(sponsor.id, name, (hash = sent)),
    onRejected: () => markSent(sponsor.id, name, null),
  };
  try {
    const value = await send(sponsor, deal, request, signature, hooks);
    await finish(sponsor, name, { request, hash, value });
  } catch (error) {
    // Seguro que no entró: se puede pedir de nuevo sin averiguar nada.
    if (error instanceof SubmissionRejected) await markSent(sponsor.id, name, null);
    throw error;
  }
}

/** Devuelve lo que contestó el contrato: el número del puesto o el del pozo. */
async function send({ account, station, perPerson, maxPeople, advance }: TakenSponsor, deal: Deal, request: SignRequest, signature: Uint8Array, hooks: SubmitHooks): Promise<unknown> {
  const chain = phoneNetwork();
  if (request.step === "money") return (await chain.sendMoney(request.transaction, { account, signature, payer: payerKey() }, hooks)).returnValue;
  const entry = withSignature(request, signature);
  if (request.step === "station") return (await chain.openStation(deal.gate, account, entry, hooks)).station;
  const own = station as number;
  if (request.step === "phone") return (await chain.setKey(deal.gate, { ...request.term, station: own }, entry, hooks)).returnValue;
  return (await chain.deposit(deal.pool, account, { gate: deal.gate, station: own, perPerson, maxPeople, advance }, entry, hooks)).id;
}
