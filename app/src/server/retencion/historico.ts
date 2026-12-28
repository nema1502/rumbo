import type { Db } from "../base/index.ts";

// Si ya se calculan métricas, no separar identidades sin la foto transaccional del #148.
export async function antesDeBorrar(tx: Db, _ahora: number): Promise<void> {
  const metricas = await tx.one(tx.dialect === "postgres"
    ? "SELECT 1 FROM pg_attribute WHERE attrelid = 'events'::regclass AND attname = 'counts_in_metrics' AND NOT attisdropped"
    : "SELECT 1 FROM pragma_table_info('events') WHERE name = 'counts_in_metrics'");
  if (metricas) throw new Error("Falta integrar el resguardo de métricas (#148)");
}
