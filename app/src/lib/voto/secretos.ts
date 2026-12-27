// Los secretos de quien vota, guardados solo en este navegador. Nacen acá, nunca viajan, y se borran apenas el voto
// queda contado: con ellos, quien tenga este celular podría buscar el voto en el registro público y ver qué eligió.
import { hash2, randomNumber } from "./poseidon.ts";
import type { VoterSecrets } from "./tipos.ts";

type Store = Pick<Storage, "getItem" | "setItem">;
const PREFIX = "rumbo.voto.v1.";

/** "Todavía no votó" lleva los secretos; "ya votó" no lleva nada: ni la opción, ni un enlace a su voto. */
export type LocalVote = ({ voted: false } & VoterSecrets) | { voted: true };

/** Una entrada por credencial: en un mismo celular puede haber dos (la de una pareja, la de un hijo). */
const keyFor = (ballotId: string, passId: string) => `${PREFIX}${ballotId}.${passId}`;

const isNumber = (value: unknown): value is string => typeof value === "string" && /^\d{1,78}$/.test(value);

export function readLocalVote(store: Store, ballotId: string, passId: string): LocalVote | null {
  try {
    const data = JSON.parse(store.getItem(keyFor(ballotId, passId)) ?? "null") as Record<string, unknown> | null;
    if (data?.voted === true) return { voted: true };
    if (data && isNumber(data.nullifier) && isNumber(data.trapdoor)) return { voted: false, nullifier: data.nullifier, trapdoor: data.trapdoor };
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

/** El voto quedó contado: se borran los secretos y queda solo que ya votó. */
export function forgetSecrets(store: Store, ballotId: string, passId: string): void {
  store.setItem(keyFor(ballotId, passId), JSON.stringify({ voted: true }));
}

/** Lo único que sale del navegador al anotarse: un número que no dice nada de los secretos. */
export function commitmentOf(secrets: VoterSecrets): string {
  return String(hash2(BigInt(secrets.nullifier), BigInt(secrets.trapdoor)));
}
