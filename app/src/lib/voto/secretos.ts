// Los secretos de quien vota, guardados solo en este navegador. Nacen acá, nunca viajan, y se borran apenas la red
// muestra que el voto quedó contado, o que la votación cerró sin él: con ellos, quien tenga este celular podría buscar
// el voto en el registro público y ver qué eligió.
import { isContract } from "./nodo.ts";
import { hash2, randomNumber } from "./poseidon.ts";
import type { VoterSecrets } from "./tipos.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const PREFIX = "rumbo.voto.v1.";

/** El servidor dice ahora otro contrato que el de cuando esta persona se anotó, o algo que no es un contrato. */
export class ContractChanged extends Error {}

/** Lo que se sabe del camino de esta persona, además de sus secretos. */
interface Progress {
  /** El contrato de la votación en la que se anotó. Queda fijo: si después el servidor dice otro, no se vota. */
  contractId?: string;
  /** La pregunta, para seguir mostrando la votación si el servidor la deja de nombrar. */
  question?: string;
  /** Ya está en la lista, y desde cuándo conviene votar aunque no se anote nadie más (mezcla.ts). */
  opensAt?: number;
  /** Un voto salió de acá y no se supo si llegó. Cuál era la opción no se guarda. */
  sent?: boolean;
  /** Después de recargar salió otro, quizás con otra opción: quien los llevaba pudo mandar cualquiera de los dos. */
  twice?: boolean;
}

/**
 * "Todavía no votó" lleva los secretos; "ya votó", solo en qué contrato, que es el mismo para todos los que votaron
 * ahí: ni la opción, ni un enlace a su voto.
 */
export type LocalVote = ({ voted: false } & VoterSecrets & Progress) | { voted: true; contractId?: string };

/** Una entrada por credencial: en un mismo celular puede haber dos (la de una pareja, la de un hijo). */
const keyFor = (ballotId: string, passId: string) => `${PREFIX}${ballotId}.${passId}`;

const isNumber = (value: unknown): value is string => typeof value === "string" && /^\d{1,78}$/.test(value);

export function readLocalVote(store: Store, ballotId: string, passId: string): LocalVote | null {
  try {
    const data = JSON.parse(store.getItem(keyFor(ballotId, passId)) ?? "null") as Record<string, unknown> | null;
    const contract = typeof data?.contractId === "string" && { contractId: data.contractId };
    if (data?.voted === true) return { voted: true, ...contract };
    if (data && isNumber(data.nullifier) && isNumber(data.trapdoor)) {
      const progress: Progress = { ...contract, ...(typeof data.question === "string" && { question: data.question }), ...(typeof data.opensAt === "number" && { opensAt: data.opensAt }), ...(data.sent === true && { sent: true }), ...(data.twice === true && { twice: true }) };
      return { voted: false, nullifier: data.nullifier, trapdoor: data.trapdoor, ...progress };
    }
  } catch {
    /* sin almacenamiento o con algo ajeno guardado: como si no hubiera nada */
  }
  return null;
}

/**
 * Los secretos de esta credencial para esta votación. Si ya había, son los mismos: un pedido de anotarse que se cortó
 * pudo haber llegado igual, y con otros secretos esa anotación no serviría para votar. Quedan guardados, con el
 * contrato al lado, antes de devolverlos; si el navegador no deja guardar, falla acá y no se anota a nadie.
 */
export function getOrCreateSecrets(store: Store, ballotId: string, passId: string, contractId: string): VoterSecrets {
  const existing = readLocalVote(store, ballotId, passId);
  if (existing?.voted) throw new Error("ya votó");
  if (existing) {
    if (pinContract(store, ballotId, passId, contractId) !== contractId) throw new ContractChanged();
    return { nullifier: existing.nullifier, trapdoor: existing.trapdoor };
  }
  if (!isContract(contractId)) throw new ContractChanged();
  const secrets: VoterSecrets = { nullifier: String(randomNumber()), trapdoor: String(randomNumber()) };
  store.setItem(keyFor(ballotId, passId), JSON.stringify({ ...secrets, contractId }));
  const saved = readLocalVote(store, ballotId, passId);
  if (!saved || saved.voted || saved.nullifier !== secrets.nullifier) throw new Error("no se guardó");
  return secrets;
}

/** Anota por dónde va, al lado de los secretos. Si el navegador justo no deja escribir, se sigue igual: no es indispensable. */
export function saveProgress(store: Store, ballotId: string, passId: string, progress: Progress): void {
  const local = readLocalVote(store, ballotId, passId);
  if (!local || local.voted) return;
  const { voted: _voted, ...saved } = local;
  try {
    store.setItem(keyFor(ballotId, passId), JSON.stringify({ ...saved, ...progress }));
  } catch {
    /* sigue lo que ya estaba guardado */
  }
}

/**
 * El contrato con el que se anotó esta persona. Quien se anotó antes de que se guardara se queda con el primero que
 * ve: desde ahí tampoco cambia.
 */
export function pinContract(store: Store, ballotId: string, passId: string, contractId: string): string {
  const local = readLocalVote(store, ballotId, passId);
  if (!local || local.voted) return contractId;
  if (!local.contractId) saveProgress(store, ballotId, passId, { contractId });
  return local.contractId ?? contractId;
}

/** La votación cerró sin este voto: los secretos ya no sirven para nada, y no se deja nada guardado. */
export function dropSecrets(store: Store, ballotId: string, passId: string): void {
  store.removeItem(keyFor(ballotId, passId));
}

/** El voto quedó contado: se borran los secretos y queda solo que ya votó, y en qué contrato. */
export function forgetSecrets(store: Store, ballotId: string, passId: string): void {
  const contractId = readLocalVote(store, ballotId, passId)?.contractId;
  store.setItem(keyFor(ballotId, passId), JSON.stringify({ voted: true, contractId }));
}

/** Las votaciones en las que esta credencial se anotó desde este navegador y todavía no votó. */
export function waitingBallots(store: Store & Pick<Storage, "key" | "length">, passId: string): Array<{ id: string; question: string }> {
  const waiting: Array<{ id: string; question: string }> = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i) ?? "";
    if (!key.startsWith(PREFIX) || !key.endsWith(`.${passId}`)) continue;
    const id = key.slice(PREFIX.length, -passId.length - 1);
    const local = readLocalVote(store, id, passId);
    if (local && !local.voted && local.opensAt !== undefined && local.question) waiting.push({ id, question: local.question });
  }
  return waiting;
}

/** Lo único que sale del navegador al anotarse: un número que no dice nada de los secretos. */
export function commitmentOf(secrets: VoterSecrets): string {
  return String(hash2(BigInt(secrets.nullifier), BigInt(secrets.trapdoor)));
}
