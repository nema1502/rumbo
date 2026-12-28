import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { Socket } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR, eventoDePrueba } from "./lib/entorno.mjs";
import { startLocalPostgres } from "../scripts/lib/postgres-local.mjs";
import { restore, snapshot } from "../scripts/lib/copia.mjs";
import { assertDataConfig, closeDb, getDb } from "../src/server/base/index.ts";
import { migratePostgres } from "../src/server/base/migrar.ts";
import { openPostgres } from "../src/server/base/postgres.ts";
import { plainSecrets } from "../src/server/base/cifrado.ts";
import { getRepo } from "../src/server/repo.ts";

const normal = { RUMBO_REPO: "postgres", RUMBO_DATA_KEY: Buffer.alloc(32, 1).toString("base64") };
const ensayo = {
  ...normal, RUMBO_ENSAYO: "1", RUMBO_ENSAYO_DESTINO: "rol.ensayo@pool.invalid:6543/postgres",
  DATABASE_URL: "postgres://rol.ensayo:ficticia%40@pool.invalid:6543/postgres",
};

function configurar(env) {
  for (const key of [...Object.keys(ensayo), "RUMBO_RESTORE_URL"]) delete process.env[key];
  Object.assign(process.env, env);
}

test("ensayo: destino exacto, incluido el proyecto del pooler; sin valores implícitos ni parámetros", () => {
  configurar(ensayo);
  assert.equal(assertDataConfig(), "postgres");
  const url = ensayo.DATABASE_URL;
  for (const wrong of [
    url.replace("rol.ensayo", "rol.otro"), url.replace("rol.", "otro."), url.replace("pool", "otro"),
    url.replace("6543", "5432"), url.replace("/postgres", "/otra"), url.replace(":6543", ""),
    url.replace("ficticia%40", ""), url.replace("rol.ensayo", ""), url.replace("pool", "otro,pool"),
    url.replace("pool", "otro%2Cpool"), url.replace("pool", "otro@pool"), url.replace("/postgres", "/otra/../postgres"),
    url + "?host=otro", url + "?user=rol.otro", url + "?options=otro", url + "#otro", "",
  ]) {
    process.env.DATABASE_URL = wrong;
    assert.throws(assertDataConfig, (e) => /ensayo/i.test(e.message) && !e.message.includes("ficticia"), wrong);
  }
  for (const key of ["RUMBO_ENSAYO", "RUMBO_ENSAYO_DESTINO", "RUMBO_REPO"]) {
    configurar(ensayo);
    delete process.env[key];
    assert.throws(assertDataConfig, /ensayo/i);
    process.env[key] = "";
    assert.throws(assertDataConfig, /ensayo/i);
  }
  configurar({ ...normal, DATABASE_URL: url + "?sslmode=require" });
  assert.equal(assertDataConfig(), "postgres");
});

test("ensayo: ni la app ni migrar, copiar o restaurar abren un socket equivocado", async (t) => {
  const wrong = { ...ensayo, DATABASE_URL: "postgres://rol.otro:ficticia@127.0.0.1:5432/postgres" };
  configurar(wrong);
  const socket = t.mock.method(Socket.prototype, "connect", () => { throw new Error("conexión inesperada"); });
  assert.throws(getDb, /ensayo/i);
  assert.throws(() => openPostgres(wrong.DATABASE_URL, plainSecrets), /ensayo/i);
  await assert.rejects(snapshot(), /ensayo/i);
  configurar({ ...ensayo, RUMBO_RESTORE_URL: wrong.DATABASE_URL });
  await assert.rejects(restore({ version: 1, migrations: [] }), /ensayo/i);
  assert.equal(socket.mock.callCount(), 0);
  const migration = `
    import { Socket } from "node:net";
    Socket.prototype.connect = () => process.exit(42);
    await import("./scripts/db-migrate.mjs");
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", migration], { env: wrong, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ensayo/i);
  assert.doesNotMatch(result.stderr + result.stdout, /ficticia|Migrando/);
});

test("dos Postgres locales: cada evento se ve solo en su base", async (t) => {
  const a = await startLocalPostgres();
  t.after(() => a.stop());
  const b = await startLocalPostgres();
  t.after(() => b.stop());
  t.after(closeDb);
  const otro = { ...normal, DATABASE_URL: a.url };
  const local = { ...ensayo, DATABASE_URL: b.url.replace("postgres@", "postgres:ficticia@"), RUMBO_ENSAYO_DESTINO: b.url.slice("postgres://".length) };
  for (const [env, slug] of [[otro, "otro"], [local, "ensayo"]]) {
    configurar(env);
    await migratePostgres(getDb(), join(APP_DIR, "src/server/migrations-pg"));
    await eventoDePrueba(getRepo(), { slug });
    configurar(env === otro ? local : otro);
    assert.throws(getDb, /ensayo/i, "no reutilizar la conexión anterior");
    await closeDb();
  }
  for (const [env, propio, ajeno] of [[local, "ensayo", "otro"], [otro, "otro", "ensayo"]]) {
    configurar(env);
    assert.equal((await getRepo().getEventBySlug(propio)).slug, propio);
    assert.equal(await getRepo().getEventBySlug(ajeno), null);
    await closeDb();
  }
});
