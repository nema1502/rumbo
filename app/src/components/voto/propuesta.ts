// La votación que quedó elegida al armar la isla, escrita como para abrirla: la pregunta y las opciones.
import type { T } from "@/i18n/index.ts";
import type { BallotTopic } from "@/world/types.ts";

/** Cuántas opciones trae escritas la charla o el próximo tema (mundo.votacion.<tema>.1 a .3). */
const OPCIONES_ESCRITAS = 3;

export interface Propuesta {
  pregunta: string;
  opciones: string[];
}

/** El mejor proyecto se elige entre los equipos del evento, a medida que se arman. Lo demás viene escrito. */
export function propuestaDe(tema: BallotTopic, equipos: string[], t: T): Propuesta {
  const opciones = tema === "project" ? equipos : Array.from({ length: OPCIONES_ESCRITAS }, (_, i) => t(`mundo.votacion.${tema}.${i + 1}`));
  return { pregunta: t(`mundo.votacion.${tema}`), opciones };
}
