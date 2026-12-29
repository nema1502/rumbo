import type { Db } from "../base/index.ts";

// El código puede llegar antes que la migración. No memorizar una ausencia.
export async function retentionInstalled(db: Db): Promise<boolean> {
  if (db.dialect === "postgres") return !!(await db.one("SELECT 1 WHERE to_regclass('retention_pass') IS NOT NULL"));
  return !!(await db.one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'retention_pass'"));
}
