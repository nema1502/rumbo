// La lista de lo que ya se entregó, al lado de la isla: una línea por mesa, con el nombre que le puso quien organiza y el
// número que la isla ya mostró. Lo que no tiene mesa en la isla (una foto, una taza) también figura.
import type { T } from "../../../i18n/index.ts";
import type { IconName } from "../../../world/icon-paths.ts";
import { placeKey } from "../../../world/places.ts";
import { servingNow, tableOf, type Served } from "../../../world/tables.ts";
import { TABLE_IDS, type TableId, type WorldState } from "../../../world/types.ts";

export interface LiveRow {
  id: string;
  icon: IconName;
  label: string;
  count: number;
}

/** Más líneas que estas no se leen desde el fondo de la sala. Las demás están en las cifras. */
export const MAX_ROWS = 6;

/** Cómo se llama lo que entrega una mesa: el nombre de su canje o, si entrega más de uno, el de la mesa. */
export function tableName(t: T, served: readonly Served[], table: TableId): string {
  const now = servingNow(served, table);
  return now.length === 1 ? now[0]!.name : t(placeKey(table, "corto"));
}

export function liveRows(t: T, served: readonly Served[], shown: WorldState): LiveRow[] {
  const rows: LiveRow[] = [];
  for (const table of TABLE_IDS) {
    const count = shown.handed[table];
    if (count !== undefined) rows.push({ id: table, icon: table, label: tableName(t, served, table), count });
  }
  for (const { id, name, delivered, ...benefit } of served) {
    if (tableOf(benefit) === null) rows.push({ id, icon: "check", label: name, count: delivered });
  }
  if (shown.stamps > 0) rows.push({ id: "stamps", icon: "booths", label: t("mundo.vivo.sellos"), count: shown.stamps });
  if (shown.raffle && shown.raffle.eligible > 0) {
    const label = t(shown.raffle.frozen ? "mundo.vivo.sorteoCerrado" : "mundo.vivo.enSorteo");
    rows.push({ id: "raffle", icon: "raffle", label, count: shown.raffle.eligible });
  }
  return rows;
}
