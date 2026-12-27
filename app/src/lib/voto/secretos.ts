// Los secretos de quien vota, guardados solo en este navegador. Nacen acá, nunca viajan, y se borran apenas la red
// muestra que el voto quedó contado, o que la votación cerró sin él: con ellos, quien tenga este celular podría buscar
// el voto en el registro público y ver qué eligió.
import { hash2, randomNumber } from "./poseidon.ts";
import type { VoterSecrets } from "./tipos.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const PREFIX = "rumbo.voto.v1.";

/** El servidor dice ahora otro contrato que el de cuando esta persona se anotó. */
export class ContractChanged extends Error {}

/** Lo que se sabe del camino de esta persona, además de sus secretos. */
interface Progress {
  /** El contrato de la votación en la que se anotó. Queda fijo: si después el servidor dice otro, no se vota. */
  contractId?: string;
  /** Ya está en la lista, y desde cuándo conviene votar aunque no se anote nadie más (mezcla.ts). */
  opensAt?: number;
  /** Un voto salió de acá y no se supo si llegó. Cuál era la opción no se guarda. */
  sent?: boolean;
}

/** "Todavía no votó" lleva los secretos; "ya votó" no lleva nada: ni la opción, ni un enlace a su voto. */
export type LocalVote = ({ voted: false } & VoterSecrets & Progress) | { voted: true };

/** Una entrada por credencial: en un mismo celular puede haber dos (la de una pareja, la de un hijo). */
const keyFor = (ballotId: string, passId: string) => `${PREFIX}${ballotId}.${passId}`;

const isNumber = (value: unknown): value is string => typeof value === "string" && /^\d{1,78}$/.test(value);

export function readLocalVote(store: Store, ballotId: string, passId: string): LocalVote | null {
  try {
    const data = JSON.parse(store.getItem(keyFor(ballotId, passId)) ?? "null") as Record<string, unknown> | null;
    if (data?.voted === true) return { voted: true };
    if (data && isNumber(data.nullifier) && isNumber(data.trapdoor)) {
      const progress: Progress = { ...(typeof data.contractId === "string" && { contractId: data.contractId }), ...(typeof data.opensAt === "number" && { opensAt: data.opensAt }), ...(data.sent === true && { sent: true }) };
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

/** El voto quedó contado: se borran los secretos y queda solo que ya votó. */
export function forgetSecrets(store: Store, ballotId: string, passId: string): void {
  store.setItem(keyFor(ballotId, passId), JSON.stringify({ voted: true }));
}

/** Lo único que sale del navegador al anotarse: un número que no dice nada de los secretos. */
export function commitmentOf(secrets: VoterSecrets): string {
  return String(hash2(BigInt(secrets.nullifier), BigInt(secrets.trapdoor)));
}
