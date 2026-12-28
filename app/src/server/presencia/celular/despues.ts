import { describeForLog } from "../../log.ts";

/**
 * Deja que algo ya empezado termine después de contestar, y anota si falla. En Vercel la función se apaga al contestar si nadie le
 * avisa; en un guion o en una prueba, sigue solo. next/server se pide acá adentro porque los guiones no lo tienen a mano.
 */
export function keepAlive(what: string, work: Promise<unknown>): void {
  const settled = work.catch((error: unknown) => console.warn(`[auspicio] ${what}: ${describeForLog(error)}`));
  void import("next/server").then(({ after }) => after(() => settled)).catch(() => undefined);
}
