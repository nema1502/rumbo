// Quién tiene cada llave de un auspicio: quién puso la plata y quién autoriza los celulares que cuentan. De eso depende cuánto se le puede
// creer a la cuenta, y se dice igual en su página pública y en el informe.
import type { PoolView } from "../../server/pozo.ts";

/**
 *   phone      quien auspicia, con la llave en su celular: ni quien organiza ni Rumbo pueden sumar a nadie
 *   player     lo mismo, en el juego: la gente es inventada
 *   test       una cuenta de prueba que guarda Rumbo, y los celulares los autoriza quien organiza
 *   sample     la misma cuenta, en el evento de muestra: cuenta cualquier celular que atienda la puerta
 *   script     un programa con todas las llaves
 * Y los que no abrió este servidor, por lo que dice el contrato:
 *   sponsor    contó en un puesto de quien auspicia. No se sabe quién guarda esa llave
 *   organizer  contó en la puerta de quien organiza, que es quien cobra
 */
export type KeyHolder = "phone" | "player" | "test" | "sample" | "script" | "sponsor" | "organizer";

interface HolderFacts {
  /** El evento, si el auspicio lo abrió este servidor. */
  own: { autoAuthorize: boolean; heldBy: "server" | "phone" } | null;
  /** Se jugó en el evento de práctica. */
  isPractice: boolean;
  /** El que publicó Rumbo con el guion que tiene todas las llaves. */
  isScripted: boolean;
}

export function keyHolder(countedBy: PoolView["countedBy"], { own, isPractice, isScripted }: HolderFacts): KeyHolder {
  if (isPractice) return "player";
  if (isScripted) return "script";
  if (!own) return countedBy;
  if (own.heldBy === "phone") return "phone";
  return own.autoAuthorize ? "sample" : "test";
}
