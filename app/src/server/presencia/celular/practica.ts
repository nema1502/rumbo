// In English: the practice event that every game of /auspiciar shares. Its people are invented and their phones are keys of this
// server, and its organizer is an account of this server too. The sponsor is the only one who is not.
//
// El evento de práctica de /auspiciar, que es de todos los juegos: cada quien abre ahí su propio puesto y su propio pozo, y nadie se
// pisa. La gente es inventada, con su entrada de verdad en la red; sus celulares y quien organiza son llaves de este servidor. Lo
// único que no es del servidor es quien auspicia. Lo arma scripts/evento-practica.mjs; sin él, /auspiciar no se ofrece.
import { CHARACTERS } from "../../../lib/nombres-muestra.ts";
import type { SignedReading } from "../../../lib/presencia-lectura.ts";
import { gateCertificateMessage, hereMessage, readingMessage, type GateScope } from "../../../lib/presencia-mensajes.ts";
import { base32Encode, bytesToBase64url, joinSignedPayload, windowOf, type SignedPresence } from "../../../lib/qr-codec.ts";
import type { Arrival, Deal } from "../../../lib/sponsor/types.ts";
import { getDb } from "../../base/index.ts";
import { getEnv } from "../../env.ts";
import { getEventQrKeys } from "../../qr-keys.ts";
import { signWithSeed } from "../../qr.ts";
import { getRepo, type EventRecord } from "../../repo.ts";
import { getGate } from "../../stellar.ts";
import { intruderKey, personKeys } from "./llaves.ts";
import { gameAt, phoneTablesReady, visitsOf } from "./tablas.ts";

/** La gente del evento, con nombres que se ve que son inventados. */
const PEOPLE = CHARACTERS.slice(0, 8);
/** La última no llega nunca: es a quien quieren sumar sin que nadie la lea. */
export const ABSENT = PEOPLE.length - 1;
export const nameOf = (person: number): string => PEOPLE[person] ?? "";
export const peopleAccounts = (eventId: string) => PEOPLE.map((_, person) => personKeys(eventId, person).account);
/** Quién es esa cuenta entre la gente del evento, o -1. */
export const personOf = (eventId: string, account: string): number => peopleAccounts(eventId).findIndex((key) => key.publicKey() === account);

export interface Practice {
  event: EventRecord;
  /** El contrato de las entradas de su gente. */
  pass: string;
}

/** Con menos que esto por delante no empieza ningún juego. */
const TIME_TO_PLAY_MS = 60 * 60_000;

/** El evento de práctica de este servidor, o null si no se armó, terminó o es de otra cuenta de puerta. */
export async function practiceEvent(): Promise<Practice | null> {
  if (!(getEnv("STELLAR_GATE_SECRET") ?? getEnv("STELLAR_SPONSOR_SECRET")) || !(await phoneTablesReady())) return null;
  const row = await getDb().one(
    `SELECT g.event_id, p.contract_id FROM event_gates g JOIN gate_passes p ON p.event_id = g.event_id JOIN pool_contracts c ON c.contract_id = g.pool_contract
     WHERE g.practice = ? AND c.operator = ? AND g.closes_at > ? ORDER BY g.closes_at DESC LIMIT 1`,
    [true, getGate().publicKey(), new Date(Date.now() + TIME_TO_PLAY_MS).toISOString()],
  );
  const event = row && (await getRepo().getEventById(String(row.event_id)));
  return event ? { event, pass: String(row.contract_id) } : null;
}

/** Si acá se puede jugar: es lo que hace que otras páginas lo ofrezcan. Si no se sabe, no se ofrece. */
export const offersGame = (): Promise<boolean> => practiceEvent().then(Boolean, () => false);

/**
 * A quiénes leyó quien jugó ese auspicio, en orden: su página muestra a esa misma gente. Null si esa puerta no es la de un evento de
 * práctica. Ahí la gente es inventada, aunque la plata la haya puesto cualquiera.
 */
export async function practiceCrowd(gate: string, poolId: string): Promise<string[] | null> {
  if (!(await phoneTablesReady()) || !(await getDb().one("SELECT 1 AS yes FROM event_gates WHERE contract_id = ? AND practice = ?", [gate, true]))) return null;
  const game = await gameAt(gate, Number(poolId));
  return game ? (await visitsOf(game.id)).filter(({ status }) => status === "counted").map(({ person }) => nameOf(person)) : [];
}

/** Deja el evento listo para que se juegue en él. */
export async function markPractice(eventId: string): Promise<void> {
  await getDb().run("UPDATE event_gates SET practice = ? WHERE event_id = ?", [true, eventId]);
}

// ---------- Los celulares de esa gente ----------

const scopeOf = ({ network, gate }: Deal): GateScope => ({ networkPassphrase: network, gate });

/** Lo que firma el celular de una persona en esa ventana: "estoy en este puesto". Con el certificado del evento sobre ese celular. */
function presenceOf({ event, pass }: Practice, privateKey: Uint8Array, deal: Deal, station: number, person: number, windows: number[]): SignedPresence[] {
  const { account, phone } = personKeys(event.id, person);
  const own = { station, account: account.publicKey(), phone: new Uint8Array(phone.rawPublicKey()), pass };
  const certificateSignature = signWithSeed(privateKey, gateCertificateMessage(scopeOf(deal), own.account, pass, own.phone));
  return windows.map((window) => ({ ...own, certificateSignature, window, signature: new Uint8Array(phone.sign(Buffer.from(hereMessage(scopeOf(deal), own.account, station, window)))) }));
}

/** Cuántos códigos se mandan de una vez: tres minutos. Así se lee a varias personas sin esperar al servidor entre una y otra. */
const CODES = 9;
/** Un número de credencial cualquiera: en este QR no va firmado, y acá nadie lo usa. */
const PASS_NUMBER = "PRACTICA";

/** Las personas que llegan ahora, cada una con lo que va a mostrar su celular. */
export async function arrivals(practice: Practice, deal: Deal, station: number, people: readonly number[]): Promise<Arrival[]> {
  if (people.length === 0) return [];
  const { privateKey } = await getEventQrKeys(practice.event.id);
  const window = windowOf(Date.now());
  const windows = Array.from({ length: CODES }, (_, i) => window + i);
  return people.map((person) => ({
    person,
    name: nameOf(person),
    window,
    codes: presenceOf(practice, privateKey, deal, station, person, windows).map((s) => joinSignedPayload(PASS_NUMBER, s, base32Encode(new Uint8Array([...s.phone, ...s.certificateSignature])))),
  }));
}

/** La trampa: el servidor dice que leyó a quien no vino, con todo lo que puede firmar. Le falta un celular que autorice quien auspicia. */
export async function forgedReading(practice: Practice, deal: Deal, station: number): Promise<SignedReading> {
  const at = Math.floor(Date.now() / 1000) - 2;
  const { privateKey } = await getEventQrKeys(practice.event.id);
  const [presence] = presenceOf(practice, privateKey, deal, station, ABSENT, [windowOf(at * 1000)]);
  const { account, phone, certificateSignature, window, signature, pass } = presence!;
  const intruder = intruderKey(practice.event.id);
  return {
    pass,
    attendee: account,
    phone: bytesToBase64url(phone),
    certSig: bytesToBase64url(certificateSignature),
    window,
    phoneSig: bytesToBase64url(signature),
    station,
    scanner: bytesToBase64url(new Uint8Array(intruder.rawPublicKey())),
    at,
    scannerSig: bytesToBase64url(new Uint8Array(intruder.sign(Buffer.from(readingMessage(scopeOf(deal), { station, account, pass, phone, window, at }))))),
  };
}
