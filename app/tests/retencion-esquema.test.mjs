import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
test("la 046 instala avisos y elecciones privadas sin habilitar ningún borrado", async () => {
  const db = getDb();
  for (const table of ["retention_pass", "retention_notices"]) {
    assert.equal((await db.one(`SELECT COUNT(*) AS n FROM ${table}`)).n, 0);
    if (db.dialect === "postgres") {
      assert.equal((await db.one("SELECT relrowsecurity FROM pg_class WHERE oid = ?::regclass", [table])).relrowsecurity, true);
    }
  }
});
