// In English: the game of /auspiciar. Anyone puts 5 test USDC with a key born on their phone, reads invented people at the gate, sees the
// server fail to add someone they did not read, and gets back what is left.
//
// El juego de /auspiciar: cualquiera pone 5 USDC de prueba con una llave que nació en su celular, lee a la gente que llega, ve cómo el
// servidor no puede sumar a quien no leyó, y recibe lo que sobra. Todo pasa en la red, y cada paso se retoma donde quedó.
import { checkProof, parseDeviceKey } from "../../../lib/presencia-lectura.ts";
import { bytesToBase64url } from "../../../lib/qr-codec.ts";
import { verifyQrSignature } from "../../../lib/qr-verify.ts";
import { isOwner } from "../../../lib/sponsor/ownership.ts";
import type { Deal, GameAction, GameAnswer, GameCaller, GameError, GameState, SignRequest } from "../../../lib/sponsor/types.ts";
import { tryExclusive } from "../../compartido.ts";
import { getEnv } from "../../env.ts";
import { sponsorActions, sponsorGames } from "../../limites.ts";
import { describeForLog } from "../../log.ts";
import { readPool } from "../../pozo.ts";
import { getEventPublicKey } from "../../qr-keys.ts";
import { ContractError, UsdcUnavailable, fromStroops, toStroops } from "../../stellar.ts";
import { ALREADY_SEEN, COUNTED, presenceChain } from "../contrato.ts";
import { keepAlive } from "./despues.ts";
import { organizerKey } from "./llaves.ts";
import { SponsorProblem, dealOf, inTurn, nextToSign, phoneStep, sendSigned } from "./pasos.ts";
import { ABSENT, arrivals, forgedReading, nameOf, peopleAccounts, personOf, practiceEvent, type Practice } from "./practica.ts";
import { phoneNetwork } from "./red.ts";
import { createGame, gamesSince, getSponsorRow, lastGame, markSent, markSponsor, markVisit, openGame, saveVisit, stepsOf, visitsOf, type SponsorVisit, type TakenSponsor, type Terms } from "./tablas.ts";

/** Lo que se pone en cada juego. Es fijo: 1 USDC por persona, hasta cinco. */
export const GAME: Terms = { perPerson: toStroops(1), maxPeople: 5, advance: 0n };

/** Cuántos juegos empiezan en veinticuatro horas, entre todos. Cada uno cuesta unos 8 XLM de prueba. RUMBO_SPONSOR_GAMES_PER_DAY lo cambia. */
const DEFAULT_GAMES_PER_DAY = 1000;
function gamesPerDay(): number {
  const n = Number(getEnv("RUMBO_SPONSOR_GAMES_PER_DAY", String(DEFAULT_GAMES_PER_DAY)));
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_GAMES_PER_DAY;
}
const DAY_MS = 24 * 60 * 60_000;

/** Cuánta gente se ofrece por adelantado, para leer a varias seguidas. */
const IN_SIGHT = 3;
/** El nodo puede venir un ledger atrás de la autorización del celular. */
const UNKNOWN_KEY = 102;
const ALREADY_CLOSED = 206;
const LAG_MS = 1_200;
const LAG_TRIES = 6;
/** Una lectura sin respuesta desde hace más que esto es de un pedido que se cortó. */
const STUCK_MS = 75_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Un pedido que no puede seguir, con lo que se le dice a la pantalla. */
class Refused extends Error {
  readonly error: GameError;
  constructor(error: GameError) {
    super(error);
    this.error = error;
  }
}

/** Un juego con todo lo que hace falta para seguirlo. */
interface Table {
  practice: Practice;
  deal: Deal;
  game: TakenSponsor;
}

// ---------- Cómo está ----------

const earned = (counted: number): bigint => GAME.perPerson * BigInt(Math.min(counted, GAME.maxPeople));

async function stateOf({ practice, deal, game }: Table): Promise<GameState> {
  const [steps, visits] = await Promise.all([stepsOf(game.id), visitsOf(game.id)]);
  const read = visits.filter((v) => v.person !== ABSENT);
  const cheat = visits.find((v) => v.person === ABSENT);
  const phase = game.closedAt ? "closed" : game.poolId === null ? "signing" : "open";
  const left = phase === "open" && read.length < GAME.maxPeople ? peopleAccounts(practice.event.id).flatMap((_, person) => (person === ABSENT || read.some((v) => v.person === person) ? [] : [person])) : [];
  const tx = (step: string) => steps.get(step)?.txHash ?? undefined;
  return {
    phase,
    account: game.account,
    station: game.station,
    deposit: fromStroops(game.perPerson * BigInt(game.maxPeople)),
    people: read.map(({ person, status, txHash }) => ({ person, name: nameOf(person), status, txHash })),
    arriving: await arrivals(practice, deal, game.station ?? 0, left.slice(0, IN_SIGHT)),
    paid: fromStroops(game.paid),
    cheat: cheat?.txHash ? { name: nameOf(ABSENT), code: Number(cheat.code), txHash: cheat.txHash } : null,
    returned: game.refunded === null ? null : fromStroops(game.refunded),
    path: game.poolId === null ? null : `/pozo/${deal.pool}/${game.poolId}`,
    txs: { account: tx("account"), money: tx("money"), station: tx("station"), phone: tx(phoneStep(game.readerKey ?? "")), deposit: tx("deposit"), paid: tx("paid"), back: tx("back") },
  };
}

// ---------- Contar a la gente ----------

/**
 * Lleva esas lecturas a la red. Puede correr a la vez para varias personas, porque cada una es otra anotación: quien lee a tres seguidas
 * no espera a la primera. Repetir la misma cuenta una sola vez.
 */
async function record({ deal, game }: Table, visits: readonly SponsorVisit[]): Promise<void> {
  let left = visits;
  for (let attempt = 1; left.length > 0; attempt++) {
    const { codes, hash } = await presenceChain().gate.recordMany(deal.gate, left.map((v) => v.reading));
    // El nodo que contestó todavía no vio la autorización de este celular: se le pregunta de nuevo.
    const isBehind = (code: number | undefined) => code === UNKNOWN_KEY && attempt < LAG_TRIES;
    for (const [i, { person }] of left.entries()) {
      const code = codes[i]!;
      if (!isBehind(code)) await markVisit(game.id, person, { status: code === COUNTED || code === ALREADY_SEEN ? "counted" : "invalid", code, txHash: code === COUNTED ? hash : null });
    }
    left = left.filter((_, i) => isBehind(codes[i]));
    if (left.length > 0) await sleep(LAG_MS);
  }
}

const isCounted = ({ status }: SponsorVisit): boolean => status === "counted";

/** Que el pozo le pague a quien organiza por la gente ya contada. De a uno por juego: quien tiene el turno mira otra vez antes de soltarlo. */
async function payUp({ deal, game }: Table): Promise<void> {
  const pay = async (): Promise<boolean> => {
    const { paid } = (await getSponsorRow(game.id)) as TakenSponsor;
    const owed = earned((await visitsOf(game.id)).filter(isCounted).length);
    if (owed <= paid) return false;
    for (let attempt = 1; attempt <= LAG_TRIES; attempt++) {
      const payment = await presenceChain().pool.settle(deal.pool, game.poolId as number);
      if (payment) {
        await markSent(game.id, "paid", payment.hash);
        await markSponsor(game.id, { paid: paid + payment.paid });
        return true;
      }
      await sleep(LAG_MS);
    }
    // Nada que pagar, ni preguntando varias veces: lo pagó un intento que se cortó antes de saberlo.
    await markSponsor(game.id, { paid: owed });
    return true;
  };
  while ((await tryExclusive(`sponsor-pay:${game.id}`, pay)) === true);
}

const payLater = (table: Table) => keepAlive("No se pudo cobrar en un juego", payUp(table));

/** Guarda lo que leyó el celular de quien juega, si las firmas son de esa gente, de ese puesto y de su celular. */
async function read(table: Table, reads: unknown): Promise<void> {
  const { practice, deal, game } = table;
  if (game.poolId === null || !Array.isArray(reads) || reads.length === 0 || reads.length > GAME.maxPeople) throw new Refused("bad_request");
  const eventKey = await getEventPublicKey(practice.event.id);
  const gate = { contract: deal.gate, networkPassphrase: deal.network, passes: [practice.pass] };
  const people = new Set<number>();
  for (const one of reads as Array<Record<string, unknown> | null>) {
    const checked = await verifyQrSignature(String(one?.code), eventKey, gate);
    const signed = checked.ok ? checked.signed : undefined;
    const person = signed?.station === game.station ? personOf(practice.event.id, signed!.account) : -1;
    const proof = one?.proof as { key: string; signature: string } | undefined;
    const reading = signed && person >= 0 && proof ? await checkProof({ networkPassphrase: deal.network, gate: deal.gate }, signed, String(one?.scannedAt), proof) : null;
    // Sin la firma del celular que autorizó quien juega no se guarda: la red tampoco la contaría.
    if (reading?.scanner !== game.readerKey) throw new Refused("not_read");
    await saveVisit(game.id, person, reading as NonNullable<typeof reading>);
    people.add(person);
  }
  await record(table, (await visitsOf(game.id)).filter((v) => v.status === "waiting" && people.has(v.person)));
  payLater(table);
}

/** Alguien quiere sumar a una persona que nadie leyó: el servidor firma todo lo que puede firmar, y la red dice que no. */
async function cheat({ practice, deal, game }: Table): Promise<void> {
  if (game.poolId === null) throw new Refused("bad_request");
  if ((await visitsOf(game.id)).some((v) => v.person === ABSENT)) return;
  const reading = await forgedReading(practice, deal, game.station as number);
  const { code, hash } = await phoneNetwork().recordAnyway(deal.gate, reading);
  await saveVisit(game.id, ABSENT, reading);
  await markVisit(game.id, ABSENT, { status: code === COUNTED ? "counted" : "invalid", code, txHash: hash });
}

/** Quien organiza termina el evento, y lo que sobra vuelve a la cuenta de quien jugó. Sin plata puesta, solo se deja. */
async function finish(table: Table): Promise<void> {
  const { practice, deal, game } = table;
  const closedAt = () => new Date().toISOString();
  if (game.poolId === null) return markSponsor(game.id, { closedAt: closedAt() });
  await record(table, (await visitsOf(game.id)).filter((v) => v.status === "waiting"));
  // Terminar también paga lo que falte.
  const refunded = await giveBack(practice, deal, game);
  await markSponsor(game.id, { refunded, paid: earned((await visitsOf(game.id)).filter(isCounted).length), closedAt: closedAt() });
}

async function giveBack(practice: Practice, deal: Deal, game: TakenSponsor): Promise<bigint> {
  const sent = (await stepsOf(game.id)).get("back")?.txHash;
  const before = sent ? await phoneNetwork().outcome(sent) : null;
  if (before?.status === "success") return BigInt(before.value as bigint);
  try {
    return (await phoneNetwork().cancel(deal.pool, game.poolId as number, organizerKey(practice.event.id), { onSubmitted: (hash) => markSent(game.id, "back", hash) })).refunded;
  } catch (error) {
    if (!(error instanceof ContractError) || error.rawCode !== ALREADY_CLOSED) throw error;
    // Un intento anterior entró y se cortó antes de saberlo.
    const pool = await readPool(deal.pool, String(game.poolId));
    if (!pool?.closed) throw error;
    return toStroops(pool.refund);
  }
}

// ---------- Lo que pide la pantalla ----------

/** El trato que se muestra antes de empezar, o null si no hay evento de práctica. Lo usa la página, sin que nadie haya tocado nada. */
export async function gameDeal(): Promise<Deal | null> {
  const practice = await practiceEvent();
  return practice && dealOf(practice.event.id, GAME);
}

/** El juego de esa cuenta: el que está a medias o, si se pide, uno nuevo. */
async function start(practice: Practice, account: string, reader: string, from: string): Promise<TakenSponsor> {
  const open = await openGame(practice.event.id, account);
  if (open) {
    // El navegador perdió la llave con la que lee, y no la de su cuenta: se autoriza la nueva.
    if (open.readerKey !== reader) await markSponsor(open.id, { readerKey: reader });
    return { ...open, readerKey: reader };
  }
  if ((await gamesSince(new Date(Date.now() - DAY_MS).toISOString())) >= gamesPerDay()) throw new Refused("full_today");
  if ((await sponsorGames().take(from)) > 0) throw new Refused("too_many");
  return createGame({ ...GAME, eventId: practice.event.id, account, readerKey: reader });
}

/** Un pedido del celular de quien juega. `from`: su conexión, para el freno. Nunca lanza: lo que falla va en `error`, con cómo quedó. */
export async function play(caller: Partial<GameCaller>, body: GameAction, from: string): Promise<GameAnswer> {
  const answer: GameAnswer = { state: null, deal: null, gate: null, sign: [], now: Date.now() };
  try {
    const practice = await practiceEvent();
    if (!practice) throw new Refused("closed");
    const eventId = practice.event.id;
    const { account, reader } = caller;
    const deal = (await dealOf(eventId, GAME)) as Deal;
    answer.deal = deal;
    if (!parseDeviceKey(reader)) throw new Refused("bad_request");
    if (!(await isOwner(account, caller.proof, deal.gate))) throw new Refused("signature");
    if (body.action !== "look" && (await sponsorActions().take(account as string)) > 0) throw new Refused("too_many");
    answer.gate = { eventKey: bytesToBase64url(await getEventPublicKey(eventId)), passes: [practice.pass] };

    let game = body.action === "start" ? await start(practice, account as string, reader as string, from) : await openGame(eventId, account as string);
    const again = async () => (game = (await getSponsorRow(game!.id)) as TakenSponsor);
    try {
      if (game) answer.sign = await act({ practice, deal, game }, body);
    } finally {
      if (game) await again();
      const shown = game ?? (await lastGame(eventId, account as string));
      answer.state = shown && (await stateOf({ practice, deal, game: shown }));
    }
  } catch (error) {
    answer.error = explain(error);
    if (answer.error === "network" || answer.error === "usdc") console.warn(`[auspicio] ${body.action}: ${describeForLog(error)}`);
  }
  answer.now = Date.now();
  return answer;
}

/** Lo que quedó sin contar o sin cobrar porque algo se cortó lo retoma quien mira. */
async function resume(table: Table): Promise<void> {
  const visits = await visitsOf(table.game.id);
  const stuck = visits.filter((v) => v.status === "waiting" && Date.parse(v.createdAt) < Date.now() - STUCK_MS);
  if (stuck.length > 0) keepAlive("No se pudo retomar un juego", record(table, stuck).then(() => payUp(table)));
  else if (table.game.paid < earned(visits.filter(isCounted).length)) payLater(table);
}

async function act(table: Table, body: GameAction): Promise<SignRequest[]> {
  const { game, deal } = table;
  const signing = () => inTurn(game.id, () => nextToSign(game, deal));
  switch (body.action) {
    case "start":
      return signing();
    case "sign":
      if (!Array.isArray(body.signed) || body.signed.length > 2) throw new Refused("bad_request");
      return inTurn(game.id, async () => {
        await sendSigned(game, deal, body.signed);
        return nextToSign(game, deal);
      });
    case "read":
      await read(table, body.reads);
      return [];
    case "cheat":
      await inTurn(game.id, () => cheat(table));
      return [];
    case "finish":
      await inTurn(game.id, () => finish(table));
      return [];
    case "look":
      if (game.poolId !== null) await resume(table);
      return [];
    default:
      throw new Refused("bad_request");
  }
}

function explain(error: unknown): GameError {
  if (error instanceof Refused) return error.error;
  if (error instanceof SponsorProblem) return error.why;
  return error instanceof UsdcUnavailable ? "usdc" : "network";
}
