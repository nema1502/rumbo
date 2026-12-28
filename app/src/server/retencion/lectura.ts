import { statSync } from "node:fs";
import { resolve } from "node:path";
import { assertDataConfig, getDb, type Db } from "../base/index.ts";
import { plainSecrets } from "../base/cifrado.ts";
import { openSqliteReadOnly } from "../base/sqlite.ts";
import { getEnv } from "../env.ts";
import { retentionInstalled } from "./schema.ts";

// La apertura normal de SQLite y PGlite crea carpetas y aplica migraciones, incluso sin eventos.
export async function conLectura<T>(leer: (db: Db) => Promise<T>, vacio: T): Promise<T> {
  async function consultar(db: Db) {
    if (!await retentionInstalled(db)) throw new Error("Falta la migración 044");
    return leer(db);
  }
  const motor = assertDataConfig();
  if (motor === "postgres") return getDb().transaction(async tx => {
    await tx.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    return consultar(tx);
  });

  const dir = getEnv("RUMBO_DATA_DIR", "./data"); // dataDir() crearía la carpeta.
  if (motor === "pglite") {
    const ruta = getEnv("RUMBO_PGLITE_DIR", resolve(dir, "pglite"));
    if (ruta === "memory" || !statSync(ruta, { throwIfNoEntry: false })) return vacio;
    throw new Error("No se puede abrir PGlite en modo de solo lectura");
  }
  const archivo = resolve(dir, "rumbo.db");
  if (!statSync(archivo, { throwIfNoEntry: false })) return vacio;
  const db = openSqliteReadOnly(archivo, plainSecrets);
  try {
    await db.exec("BEGIN");
    return await consultar(db);
  } finally {
    await db.close();
  }
}
