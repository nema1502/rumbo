// Los secretos de quien vota, guardados solo en este navegador. Nacen acá, nunca viajan, y se borran apenas el voto
// queda contado: con ellos, quien tenga este celular podría buscar el voto en el registro público y ver qué eligió.
import { hash2, randomNumber } from "./poseidon.ts";
import type { VoterSecrets } from "./tipos.ts";

type Store = Pick<Storage, "getItem" | "setItem">;
const PREFIX = "rumbo.voto.v1.";

/** Lo que se sabe del camino de esta persona, además de sus secretos. */
interface Progress {
  /** Ya está en la lista, y desde cuándo conviene votar aunque no se anote nadie más (mezcla.ts). */
  opensAt?: number;
  /** Un voto salió de acá y no se supo si llegó. Cuál era la opción no se guarda. */
  sent?: true;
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
      const progress: Progress = { ...(typeof data.opensAt === "number" && { opensAt: data.opensAt }), ...(data.sent === true && { sent: true as const }) };
      return { voted: false, nullifier: data.nullifier, trapdoor: data.trapdoor, ...progress };
    }
  } catch {
    /* sin almacenamiento o con algo ajeno guardado: como si no hubiera nada */
  }
  return null;
}

/**
 * Los secretos de esta credencial para esta votación. Si ya había, son los mismos: un pedido de anotarse que se cortó
 * pudo haber llegado igual, y con otros secretos esa anotación no serviría para votar. Quedan guardados antes de
 * devolverlos; si el navegador no deja guardar, falla acá y no se anota a nadie.
 */
export function getOrCreateSecrets(store: Store, ballotId: string, passId: string): VoterSecrets {
  const existing = readLocalVote(store, ballotId, passId);
  if (existing?.voted) throw new Error("ya votó");
  if (existing) return { nullifier: existing.nullifier, trapdoor: existing.trapdoor };
  const secrets: VoterSecrets = { nullifier: String(randomNumber()), trapdoor: String(randomNumber()) };
  store.setItem(keyFor(ballotId, passId), JSON.stringify(secrets));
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

/** El voto quedó contado: se borran los secretos y queda solo que ya votó. */
export function forgetSecrets(store: Store, ballotId: string, passId: string): void {
  store.setItem(keyFor(ballotId, passId), JSON.stringify({ voted: true }));
}

/** Lo único que sale del navegador al anotarse: un número que no dice nada de los secretos. */
export function commitmentOf(secrets: VoterSecrets): string {
  return String(hash2(BigInt(secrets.nullifier), BigInt(secrets.trapdoor)));
}
