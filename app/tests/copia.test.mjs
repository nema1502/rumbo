import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, stat, writeFile, chmod } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import postgres from "postgres";
import { migratePostgres } from "../src/server/base/migrar.ts";
import { openPostgres } from "../src/server/base/postgres.ts";
import { plainSecrets } from "../src/server/base/cifrado.ts";
import { startLocalPostgres } from "../scripts/lib/postgres-local.mjs";
import { tables } from "../scripts/lib/copia.mjs";

const key = () => randomBytes(32).toString("base64");

test("copia cifrada y vuelta a Postgres local, sin pisar datos ni dejar una carga parcial", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rumbo-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "evento.rumbo");
  const local = await startLocalPostgres();
  const db = postgres(local.url, { max: 1, prepare: false, onnotice() {} });
  t.after(async () => { await db.end(); await local.stop(); });
  const env = { DATABASE_URL: local.url, RUMBO_BACKUP_KEY: key(), RUMBO_RESTORE_URL: local.url };
  const run = (script, path = file, vars = {}) => promisify(execFile)(process.execPath,
    [`scripts/${script}.mjs`, path], { env: { ...env, ...vars } });
  const migrationDb = openPostgres(local.url, plainSecrets);
  try {
    await migratePostgres(migrationDb, "src/server/migrations-pg");
  } finally {
    await migrationDb.close();
  }
  const migrated = await db`select tablename from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'`;
  assert.deepEqual([...tables].sort(), migrated.map(row => row.tablename).sort());
  const references = await db`select child.relname as child, parent.relname as parent
    from pg_constraint fk join pg_class child on child.oid = fk.conrelid
    join pg_class parent on parent.oid = fk.confrelid
    where fk.contype = 'f' and child.relnamespace = 'public'::regnamespace`;
  assert.ok(references.length > 0);
  for (const { child, parent } of references) {
    assert.ok(tables.includes(parent) && tables.indexOf(parent) < tables.indexOf(child), `${parent} antes de ${child}`);
  }
  await db`create table unrelated (private text)`;
  await db`insert into unrelated values ('ajeno')`;
  await db`insert into persons (id,name,email,created_at) values ('p','O''Brien','persona@example.com','2026-01-01 00:00:00.123456+00')`;
  await db`insert into dev_accounts (person_id,public_key,secret_key,created_at) values ('p','public',decode('00ff10','hex'),now())`;
  await db`insert into events (id,slug,name,starts_at,place,organizer_name,created_at) values ('e','evento','E',now(),'A','B',now())`;
  await db`insert into event_actions (event_id,action,via,created_at) values ('e','uno','web',now())`;
  await db`select nextval('event_actions_id_seq')`;
  const mail = tables.includes("mail_recipients");
  if (mail) {
    await db`insert into mail_recipients (recipient, token_hash) values ('destino', 'huella')`;
    await db`insert into mail_daily (bucket, day_utc, attempts) values ('prueba', '2026-01-01', 3)`;
  }
  const result = await run("copia");
  assert.ok(!JSON.stringify(result).includes("persona@example.com"));
  const bytes = await readFile(file);
  assert.equal(bytes.includes("persona@example.com"), false);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await assert.rejects(run("copia"));
  assert.deepEqual(await readFile(file), bytes);
  const other = join(dir, "otra");
  await assert.rejects(run("copia", other, { RUMBO_DATA_KEY: env.RUMBO_BACKUP_KEY }));
  await chmod(dir, 0o755);
  await assert.rejects(run("copia", other));
  await chmod(dir, 0o700);
  await assert.rejects(run("restaurar"));
  await db`truncate events, persons restart identity cascade`;
  if (mail) await db`truncate mail_recipients, mail_daily`;
  await db`insert into schema_migrations (name) values ('otra.sql')`;
  await assert.rejects(run("restaurar"));
  await db`delete from schema_migrations where name = 'otra.sql'`;
  for (const vars of [{ RUMBO_BACKUP_KEY: key() }, { RUMBO_RESTORE_URL: "" },
    { RUMBO_RESTORE_URL: local.url + "?host=127.0.0.1" }]) {
    await assert.rejects(run("restaurar", file, vars));
  }
  bytes[bytes.length - 1] ^= 1;
  await writeFile(other, bytes);
  await assert.rejects(run("restaurar", other));
  await db`alter table event_actions add constraint impedir check (action <> 'uno')`;
  await assert.rejects(run("restaurar"));
  assert.equal((await db`select * from persons`).length, 0);
  await db`alter table event_actions drop constraint impedir`;
  await run("restaurar");
  if (mail) {
    assert.equal((await db`select token_hash from mail_recipients where recipient = 'destino'`)[0].token_hash, "huella");
    assert.equal((await db`select attempts from mail_daily where bucket = 'prueba'`)[0].attempts, 3);
  }
  assert.equal((await db`select * from unrelated`).length, 1);
  const [person] = await db`select email, encode(secret_key,'hex') as k, extract(microseconds from p.created_at)::int as us
    from persons p join dev_accounts d on p.id=d.person_id`;
  assert.deepEqual(person, { email: "persona@example.com", k: "00ff10", us: 123456 });
  const [action] = await db`insert into event_actions (event_id,action,via,created_at) values ('e','dos','web',now()) returning id`;
  assert.equal(action.id, "3");
});
