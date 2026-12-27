// Las copias de la base (pnpm db:copia y pnpm db:restaurar), contra un Postgres local de verdad: lo que se guarda va cifrado, vuelve
// entero a una base vacía de esta máquina y a ninguna otra, y lo que falla dice por qué sin mostrar un dato ni una llave.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import postgres from "postgres";
import { migrations, tablesOf } from "../scripts/lib/copia.mjs";
import { startLocalPostgres } from "../scripts/lib/postgres-local.mjs";
import { plainSecrets } from "../src/server/base/cifrado.ts";
import { migratePostgres } from "../src/server/base/migrar.ts";
import { openPostgres } from "../src/server/base/postgres.ts";

const FOLDER = "src/server/migrations-pg";
const EMAIL = "persona@example.com";
const UNIX = process.platform !== "win32";
const key = () => randomBytes(32).toString("base64");

/** Un Postgres vacío en memoria, con las migraciones de esa carpeta si se dice cuál. */
async function local(t, folder) {
  const server = await startLocalPostgres();
  const db = postgres(server.url, { max: 1, prepare: false, onnotice() {} });
  t.after(async () => { await db.end(); await server.stop(); });
  if (folder) {
    const own = openPostgres(server.url, plainSecrets);
    try {
      await migratePostgres(own, folder);
    } finally {
      await own.close();
    }
  }
  return { url: server.url, db };
}

/** Una carpeta solo de esta prueba, y los dos guiones corriendo como los corre una persona. */
async function setup(t, url) {
  const dir = await mkdtemp(join(tmpdir(), "rumbo-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "evento.rumbo");
  const env = { ...process.env, DATABASE_URL: url, RUMBO_BACKUP_KEY: key() };
  delete env.RUMBO_DATA_KEY;
  const run = (script, path = file, vars = {}) => promisify(execFile)(process.execPath, [`scripts/${script}.mjs`, path], { env: { ...env, ...vars } });
  async function refuses(why, ...command) {
    const { stderr } = await run(...command).then(() => assert.fail(`${command[0]} tenía que negarse: ${why}`), (error) => error);
    assert.match(stderr, why);
    for (const secret of [EMAIL, env.RUMBO_BACKUP_KEY, "clave-de-mentira"]) assert.ok(!stderr.includes(secret));
  }
  return { dir, file, env, run, refuses };
}

async function fill(db) {
  await db`insert into persons (id,name,email,created_at) values ('p','O''Brien',${EMAIL},'2026-01-01 00:00:00.123456+00')`;
  await db`insert into dev_accounts (person_id,public_key,secret_key,created_at) values ('p','public',decode('00ff10','hex'),now())`;
  await db`insert into events (id,slug,name,starts_at,place,organizer_name,created_at) values ('e','evento','E',now(),'A','B',now())`;
  await db`insert into event_actions (event_id,action,via,created_at) values ('e','uno','web',now())`;
  await db`select nextval('event_actions_id_seq')`;
}

test("una copia se abre solo con su llave, y vuelve entera a un Postgres vacío de esta máquina", async (t) => {
  const source = await local(t, FOLDER);
  const { dir, file, env, run, refuses } = await setup(t, source.url);
  const inBase = await source.db`select tablename from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'`;
  assert.deepEqual(tablesOf(migrations).sort(), inBase.map((row) => row.tablename).sort());
  await source.db`create table unrelated (private text)`;
  await source.db`insert into unrelated values ('ajeno')`;
  await fill(source.db);

  const saved = await run("copia");
  assert.match(saved.stdout, new RegExp(`${inBase.length} tablas y 4 filas`));
  const bytes = await readFile(file);
  assert.equal(bytes.includes(EMAIL) || saved.stdout.includes(EMAIL), false);
  if (UNIX) assert.equal((await stat(file)).mode & 0o777, 0o600);

  await refuses(/ya existe/, "copia");
  assert.deepEqual(await readFile(file), bytes);
  const other = join(dir, "otra");
  await refuses(/RUMBO_BACKUP_KEY/, "copia", other, { RUMBO_BACKUP_KEY: "corta" });
  await refuses(/llave de la app/, "copia", other, { RUMBO_DATA_KEY: env.RUMBO_BACKUP_KEY });
  await mkdir(join(dir, "repo", ".git"), { recursive: true });
  await chmod(join(dir, "repo"), 0o700);
  await refuses(/repositorio/, "copia", join(dir, "repo", "otra"));
  if (UNIX) {
    await chmod(dir, 0o755);
    await refuses(/otras personas/, "copia", other);
    await chmod(dir, 0o700);
  }

  // Ni sobre una base con datos, ni sobre una que es de otra cosa, ni sobre ninguna de afuera.
  await refuses(/de otra cosa/, "restaurar", file, { RUMBO_RESTORE_URL: source.url });
  await source.db`drop table unrelated`;
  await refuses(/ya tiene datos/, "restaurar", file, { RUMBO_RESTORE_URL: source.url });
  await refuses(/solo en esta máquina/, "restaurar", file, { RUMBO_RESTORE_URL: "postgres://rumbo:clave-de-mentira@example.com:6543/postgres" });
  await refuses(/RUMBO_RESTORE_URL/, "restaurar", file);

  const target = await local(t, FOLDER);
  const here = { RUMBO_RESTORE_URL: target.url };
  await refuses(/sin nada más/, "restaurar", file, { RUMBO_RESTORE_URL: `${target.url}?host=127.0.0.1` });
  await refuses(/llave no es/, "restaurar", file, { ...here, RUMBO_BACKUP_KEY: key() });
  const broken = Buffer.from(bytes);
  broken[broken.length >> 1] ^= 1;
  await writeFile(other, broken);
  await refuses(/dañado/, "restaurar", other, here);
  // Si algo falla a mitad de la carga, no queda nada a medias.
  await target.db`alter table event_actions add constraint impedir check (action <> 'uno')`;
  await refuses(/23514/, "restaurar", file, here);
  assert.equal((await target.db`select * from persons`).length, 0);
  await target.db`alter table event_actions drop constraint impedir`;

  const restored = await run("restaurar", file, here);
  assert.match(restored.stdout, new RegExp(`${inBase.length} tablas y 4 filas`));
  const [person] = await target.db`select email, encode(secret_key,'hex') as k, extract(microseconds from p.created_at)::int as us
    from persons p join dev_accounts d on p.id=d.person_id`;
  assert.deepEqual(person, { email: EMAIL, k: "00ff10", us: 123456 });
  const [action] = await target.db`insert into event_actions (event_id,action,via,created_at) values ('e','dos','web',now()) returning id`;
  assert.equal(action.id, "3");
  assert.equal((await target.db`select 1 from pg_tables where tablename = 'unrelated'`).length, 0);
});

test("se puede copiar antes de migrar: la copia vuelve a una base nueva con las tablas que tenía", async (t) => {
  const before = await mkdtemp(join(tmpdir(), "rumbo-migraciones-"));
  t.after(() => rm(before, { recursive: true, force: true }));
  const older = migrations.slice(0, -1);
  await Promise.all(older.map((name) => copyFile(join(FOLDER, name), join(before, name))));
  const source = await local(t, before);
  const { file, run, refuses } = await setup(t, source.url);
  await fill(source.db);
  await run("copia");

  const migrated = await local(t, FOLDER);
  await refuses(/migraciones que la copia no/, "restaurar", file, { RUMBO_RESTORE_URL: migrated.url });
  const fresh = await local(t);
  await run("restaurar", file, { RUMBO_RESTORE_URL: fresh.url });
  assert.deepEqual((await fresh.db`select name from schema_migrations order by name`).map((row) => row.name), older);
  assert.equal((await fresh.db`select email from persons`)[0].email, EMAIL);

  await source.db`insert into schema_migrations (name) values ('999-de-mañana.sql')`;
  await refuses(/999-de-mañana/, "copia", `${file}-2`);
});
