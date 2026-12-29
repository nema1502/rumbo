import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { Socket } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR, eventoDePrueba } from "./lib/entorno.mjs";
import { startLocalPostgres } from "../scripts/lib/postgres-local.mjs";
import { restore, snapshot } from "../scripts/lib/copia.mjs";
import { assertDataConfig, closeDb, getDb } from "../src/server/base/index.ts";
import { migratePostgres } from "../src/server/base/migrar.ts";
import { openSqlite } from "../src/server/base/sqlite.ts";
import { openPglite } from "../src/server/base/pglite.ts";
import { openPostgres } from "../src/server/base/postgres.ts";
import { plainSecrets } from "../src/server/base/cifrado.ts";
import { getRepo } from "../src/server/repo.ts";

function copiaAislada(t) {
  const root = mkdtempSync(join(tmpdir(), "rumbo-ensayo-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = join(root, "app");
  const script = join(app, "scripts/copiar-despliegue.mjs");
  mkdirSync(join(app, "scripts"), { recursive: true });
  copyFileSync(join(APP_DIR, "scripts/copiar-despliegue.mjs"), script);
  const pases = join(root, "contracts/rumbo-pass/deploy");
  mkdirSync(pases, { recursive: true });
  writeFileSync(join(pases, "testnet.json"), "habitual");
  writeFileSync(join(pases, "ensayo.json"), "ensayo");
  function copiar(env, status, stdout, stderr = "") {
    const result = spawnSync(process.execPath, [script], { cwd: root, env, encoding: "utf8" });
    assert.deepEqual([result.status, result.stdout, result.stderr], [status, stdout, stderr]);
    return readFileSync(join(app, "deploy/testnet.json"), "utf8");
  }
  return { copiar, pases };
}

test("copiar-despliegue: el origen alternativo es relativo a app y conserva el destino", (t) => {
  const { copiar } = copiaAislada(t);
  const env = { RUMBO_DEPLOY_SOURCE: "../contracts/rumbo-pass/deploy/ensayo.json" };
  assert.equal(copiar(env, 0, "deploy/testnet.json copiado del contrato\n"), "ensayo");
});

test("copiar-despliegue: sin variable usa el original o conserva la copia", (t) => {
  const { copiar, pases } = copiaAislada(t);
  assert.equal(copiar({}, 0, "deploy/testnet.json copiado del contrato\n"), "habitual");
  rmSync(join(pases, "testnet.json"));
  assert.equal(copiar({}, 0, "deploy/testnet.json: se usa la copia que ya había\n"), "habitual");
});

test("copiar-despliegue: si falta el origen explícito no usa otra puerta ni altera la copia", (t) => {
  const { copiar } = copiaAislada(t);
  assert.equal(copiar({}, 0, "deploy/testnet.json copiado del contrato\n"), "habitual");
  for (const source of ["falta.json", " "]) {
    const env = { RUMBO_DEPLOY_SOURCE: source };
    assert.equal(copiar(env, 1, "", "No se encontró el archivo de RUMBO_DEPLOY_SOURCE.\n"), "habitual");
    assert.equal(copiar({ ...env, RUMBO_CHAIN: "solana" }, 0, "deploy/testnet.json: no hace falta con RUMBO_CHAIN=solana\n"), "habitual");
  }
});

const normal = { RUMBO_REPO: "postgres", RUMBO_DATA_KEY: Buffer.alloc(32, 1).toString("base64") };
const ensayo = {
  ...normal, RUMBO_ENSAYO: "1", RUMBO_ENSAYO_DESTINO: "rol.ensayo@example.invalid:6543/postgres",
  DATABASE_URL: "postgres://rol.ensayo:ficticia%40@example.invalid:6543/postgres",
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
    url.replace("rol.ensayo", "rol.otro"), url.replace("rol.", "otro."), url.replace("example", "otro"),
    url.replace("6543", "5432"), url.replace("/postgres", "/otra"), url.replace(":6543", ""),
    url.replace("ficticia%40", ""), url.replace("rol.ensayo", ""), url.replace("example", "otro,example"),
    url.replace("example", "otro%2Cexample"), url.replace("example", "otro@example"), url.replace("/postgres", "/otra/../postgres"),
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

test("los repos y bases retenidos no conectan tras cambiar de entorno o destino", async (t) => {
  const socket = t.mock.method(Socket.prototype, "connect", () => { throw new Error("conexión inesperada"); });
  const otro = { ...normal, DATABASE_URL: "postgres://rol:ficticia@127.0.0.1:5401/base" };
  const local = (port) => ({ ...ensayo, DATABASE_URL: `postgres://rol:ficticia@127.0.0.1:${port}/base`, RUMBO_ENSAYO_DESTINO: `rol@127.0.0.1:${port}/base` });
  for (const [from, to] of [[otro, local(5402)], [local(5402), otro], [local(5402), local(5403)]]) {
    configurar(from);
    const db = getDb();
    const repo = getRepo();
    configurar(to);
    try {
      assert.throws(getRepo, /ensayo/i);
      await assert.rejects(repo.getEventBySlug("anterior"), /ensayo/i);
      await assert.rejects(db.one("select 1"), /ensayo/i);
      await assert.rejects(db.run("delete from events"), /ensayo/i);
      await assert.rejects(db.exec("select 1"), /ensayo/i);
      await assert.rejects(db.transaction(async () => assert.fail()), /ensayo/i);
    } finally {
      await closeDb();
    }
    assert.equal(socket.mock.callCount(), 0);
  }
});

test("las bases locales retenidas tampoco se usan en ensayo", async (t) => {
  configurar(normal);
  const sqlite = openSqlite(":memory:", plainSecrets);
  const pg = openPglite(null, plainSecrets);
  t.after(() => sqlite.close());
  t.after(() => pg.close());
  configurar(ensayo);
  for (const db of [sqlite, pg]) {
    await assert.rejects(db.exec("create table indebida (id int)"), /ensayo/i);
    await assert.rejects(db.transaction(async () => assert.fail()), /ensayo/i);
  }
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
    const db = getDb();
    const repo = getRepo();
    await assert.rejects(db.transaction(async (tx) => {
      await tx.run("update events set slug = ? where slug = ?", ["sin-confirmar", slug]);
      configurar(env === otro ? local : otro);
      await assert.rejects(tx.all("select 1"), /ensayo/i);
      await assert.rejects(tx.transaction(async () => assert.fail()), /ensayo/i);
    }), /ensayo/i, "no confirmar la escritura anterior al cambio");
    await assert.rejects(repo.getEventBySlug(slug), /ensayo/i);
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
