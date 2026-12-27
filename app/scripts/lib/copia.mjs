import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import postgres from "postgres";
import { tlsOptions } from "../../src/server/base/postgres.ts";

// Solo tablas de Rumbo, en orden de dependencias. No copiar otras tablas de Supabase.
export const tables = `organizers organizer_sessions events event_coorganizers event_account_grants
  event_invites event_slug_aliases event_contracts event_actions event_gates event_pools event_worlds
  event_logos event_qr_keys ticket_types benefits ticket_type_benefits persons dev_accounts
  import_runs passes pass_access pass_benefits checkins redemptions teams pass_teams stands
  stand_visits route_display route_goals station_codes attempt_limits ballots chain_syncs gate_passes
  leases organizer_keys phone_keys pool_contracts presences raffle_lists raffle_winners report_links
  scanner_keys scanner_sessions screen_keys spare_accounts wallet_auth_requests wallet_challenges
  wallet_links`.split(/\s+/);

const migrations = readdirSync(new URL("../../src/server/migrations-pg/", import.meta.url))
  .filter(name => name.endsWith(".sql")).sort();
if (migrations.includes("037-correo.sql")) tables.push("mail_recipients", "mail_daily");

export function backupKey() {
  const value = process.env.RUMBO_BACKUP_KEY;
  const key = Buffer.from(value, "base64");
  assert(key.length === 32 && key.toString("base64") === value);
  assert(!key.equals(Buffer.from(process.env.RUMBO_DATA_KEY ?? "", "base64")));
  return key;
}

function connect(restore) {
  const raw = restore ? process.env.RUMBO_RESTORE_URL : process.env.DATABASE_URL;
  const url = new URL(raw);
  assert(["postgres:", "postgresql:"].includes(url.protocol));
  assert(!/[?#\s]/.test(raw) && url.username && /^\/[\w-]+$/.test(url.pathname));
  const local = ["127.0.0.1", "localhost"].includes(url.hostname);
  assert(local || (!restore && /^[\w.-]+$/.test(url.hostname)));
  // No pasar la URL al driver: ni parámetros, ni varios hosts, ni resolución DNS para el destino.
  return postgres({
    host: local ? "127.0.0.1" : url.hostname, port: Number(url.port || 5432),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: url.pathname.slice(1), ssl: local ? false : tlsOptions(raw),
    max: 1, prepare: false, connect_timeout: 15, onnotice() {},
  });
}

async function schema(tx) {
  await tx`set local search_path = pg_catalog`;
  await tx`set local row_security = off`;
  await tx`set local datestyle = 'ISO, YMD'`;
  const applied = await tx`select name from public.schema_migrations`;
  assert.deepEqual(applied.map(row => row.name).sort(), migrations);
  const columns = await tx`select c.relname as tbl, a.attname as name,
    format_type(a.atttypid, a.atttypmod) as type, a.attidentity as identity
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and a.attnum > 0 and not a.attisdropped order by a.attnum`;
  return tables.map(table => {
    const fields = columns.filter(row => row.tbl === table);
    assert(fields.length && fields.every(f => /^[a-z_][a-z_0-9]*$/.test(f.name)
      && /^[a-z0-9 (),]+$/.test(f.type)
      && (!f.identity || (table === "event_actions" && f.name === "id"))));
    return { table, fields };
  });
}

export async function snapshot() {
  const db = connect(false);
  try {
    return await db.begin("isolation level repeatable read read only", async tx => {
      const layout = await schema(tx);
      const rows = {};
      for (const { table, fields } of layout) {
        // Formato de texto de Postgres, sin redondear fechas, importes o bigint en JS.
        const select = fields.map(f => `"${f.name}"::text`).join(",");
        rows[table] = await tx.unsafe(`select ${select} from public.${table}`).values();
      }
      const [seq] = await tx`select (last_value + is_called::int)::text as next from public.event_actions_id_seq`;
      return { version: 1, migrations, layout, rows, next: seq.next };
    });
  } finally {
    await db.end();
  }
}

export async function restore(data) {
  assert.equal(data.version, 1);
  assert.deepEqual(data.migrations, migrations);
  assert.deepEqual(Object.keys(data.rows).sort(), [...tables].sort());
  assert(typeof data.next === "string" && /^[1-9]\d{0,18}$/.test(data.next));
  const db = connect(true);
  try {
    await db.begin(async tx => {
      const names = ["schema_migrations", ...tables].map(t => `public.${t}`).join(",");
      await tx.unsafe(`lock table ${names} in access exclusive mode nowait`);
      const layout = await schema(tx);
      assert.deepEqual(data.layout, layout);
      for (const { table } of layout) {
        assert.equal((await tx.unsafe(`select 1 from public.${table} limit 1`)).length, 0);
      }
      for (const { table, fields } of layout) {
        // Identificadores y tipos del esquema local; del archivo solo llegan parámetros.
        const values = fields.map((f, i) => `$${i + 1}::text::${f.type}`).join(",");
        const rows = data.rows[table];
        assert(Array.isArray(rows));
        for (const row of rows) {
          assert(Array.isArray(row) && row.length === fields.length);
          assert(row.every(v => v === null || (typeof v === "string" && !v.includes("\0"))));
          await tx.unsafe(`insert into public.${table} values (${values})`, row);
        }
      }
      // RESTART es transaccional, a diferencia de setval. También cubre ids asignados a mano.
      const [seq] = await tx`select greatest(${data.next}::bigint, max(id) + 1)::text as next from public.event_actions`;
      assert(/^[1-9]\d{0,18}$/.test(seq.next));
      await tx.unsafe(`alter table public.event_actions alter column id restart with ${seq.next}`);
    });
  } finally {
    await db.end();
  }
}
