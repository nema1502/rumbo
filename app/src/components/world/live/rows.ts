// Lo que se entregó y no tiene un lugar en la isla: una foto, una taza. Lo de las mesas ya lo dice su cartel, y acá no se repite.
import { tableOf, type Served } from "../../../world/tables.ts";

/** Más líneas que estas no se leen desde el fondo de la sala. Las demás están en las cifras. */
export const MAX_ROWS = 3;

export const withoutTable = (served: readonly Served[]): Served[] => served.filter((benefit) => tableOf(benefit) === null && benefit.delivered > 0);
