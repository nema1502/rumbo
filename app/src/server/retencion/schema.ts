import type { Db } from "../base/index.ts";

// El código puede llegar antes que la migración. No memorizar una ausencia.
export async function retentionInstalled(db: Db): Promise<boolean> {
  if (db.dialect === "postgres") return !!(await db.one("SELECT 1 WHERE to_regclass('retention_pass') IS NOT NULL"));
  return !!(await db.one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'retention_pass'"));
}

/** Si ya se borraron los datos de esa credencial. Para escribir algo suyo, preguntar después de lockPassForScan y en la misma transacción. */
export async function passErased(db: Db, passId: string): Promise<boolean> {
  return (await retentionInstalled(db)) && !!(await db.one("SELECT 1 FROM retention_pass WHERE pass_id = ? AND erased_at IS NOT NULL", [passId]));
}
