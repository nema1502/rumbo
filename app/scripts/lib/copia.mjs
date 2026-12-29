// Las copias de la base, para pnpm db:copia y pnpm db:restaurar: qué se copia, cómo se lee de una sola foto y cómo se vuelve a
// cargar. Una copia lleva datos de personas: acá no se escribe nada en el disco, y lo que falla se dice sin mostrar ninguno.
import { readFileSync, readdirSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import postgres from "postgres";
import { assertRehearsalTarget, rehearsalConfigured } from "../../src/server/base/ensayo.ts";
import { tlsOptions } from "../../src/server/base/postgres.ts";

/** Un motivo escrito acá, que se puede mostrar. */
class Problem extends Error {}

export function need(ok, why) {
  if (!ok) throw new Problem(why);
}

/** Por qué falló. De un error ajeno, solo el código: su texto puede traer un dato de alguien o la dirección de la base. */
export const explain = (error) => (error instanceof Problem ? error.message : `falló la conexión, la base o el archivo (${error?.code ?? error?.name}).`);

const FOLDER = new URL("../../src/server/migrations-pg/", import.meta.url);
const sqlOf = (name) => readFileSync(new URL(name, FOLDER), "utf8");
export const migrations = readdirSync(FOLDER).filter((name) => name.endsWith(".sql")).sort();

/** Las tablas que crean esas migraciones: una nueva entra sola, y las que no son de Rumbo nunca. */
export const tablesOf = (applied) => applied.flatMap((name) => Array.from(sqlOf(name).matchAll(/^create table (?:if not exists )?(\w+)/gim), ([, table]) => table));

export function backupKey() {
  const value = process.env.RUMBO_BACKUP_KEY ?? "";
  const key = Buffer.from(value, "base64");
  need(key.length === 32 && key.toString("base64") === value, "RUMBO_BACKUP_KEY tiene que ser 32 bytes al azar en base64.");
  need(!key.equals(Buffer.from(process.env.RUMBO_DATA_KEY ?? "", "base64")), "RUMBO_BACKUP_KEY no puede ser la llave de la app (RUMBO_DATA_KEY).");
  return key;
}

function connect(variable) {
  const raw = process.env[variable] ?? "";
  if (rehearsalConfigured()) {
    need(variable === "DATABASE_URL", "no se restauran copias en el entorno de ensayo.");
    try {
      assertRehearsalTarget(raw);
    } catch (error) {
      throw new Problem(error.message);
    }
  }
  const url = URL.canParse(raw) ? new URL(raw) : null;
  need(url && ["postgres:", "postgresql:"].includes(url.protocol) && !/[?#\s]/.test(raw) && url.username && /^\/[\w-]+$/.test(url.pathname) && /^[\w.-]+$/.test(url.hostname),
    `${variable} tiene que ser postgres://usuario:clave@servidor:puerto/base, sin nada más.`);
  const local = ["127.0.0.1", "localhost"].includes(url.hostname);
  need(local || variable !== "RUMBO_RESTORE_URL", "una copia se restaura solo en esta máquina (127.0.0.1), nunca en la base publicada.");
  // No pasar la URL al driver: ni parámetros, ni varios hosts, ni resolución DNS para el destino.
  return postgres({
    host: local ? "127.0.0.1" : url.hostname, port: Number(url.port || 5432),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: url.pathname.slice(1), ssl: local ? false : tlsOptions(raw),
    max: 1, prepare: false, connect_timeout: 15, onnotice() {},
  });
}

const appliedIn = async (tx) => (await tx`select name from public.schema_migrations`).map((row) => row.name).sort();

async function schema(tx, tables) {
  await tx`set local search_path = pg_catalog`;
  await tx`set local row_security = off`;
  await tx`set local datestyle = 'ISO, YMD'`;
  // Por nombre y no por posición: en la base publicada una migración puede haber entrado después de otra con número más alto.
  const columns = await tx`select c.relname as tbl, a.attname as name,
    format_type(a.atttypid, a.atttypmod) as type, a.attidentity as identity
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and a.attnum > 0 and not a.attisdropped order by a.attname`;
  return tables.map((table) => {
    const fields = columns.filter((row) => row.tbl === table).map(({ name, type, identity }) => ({ name, type, identity }));
    need(fields.length && fields.every((f) => /^[a-z_][a-z_0-9]*$/.test(f.name) && /^[a-z0-9 (),]+$/.test(f.type) && (!f.identity || (table === "event_actions" && f.name === "id"))),
      `la tabla ${table} no está, o tiene una columna que este código todavía no sabe copiar.`);
    return { table, fields };
  });
}

/** Cada tabla después de las que nombra, para cargarlas con las claves foráneas prendidas. */
async function byDependency(tx, tables) {
  const links = await tx`select child.relname as child, parent.relname as parent from pg_constraint fk
    join pg_class child on child.oid = fk.conrelid join pg_class parent on parent.oid = fk.confrelid
    where fk.contype = 'f' and child.relnamespace = 'public'::regnamespace`;
  const sorted = new Set();
  const place = (table) => {
    for (const { child, parent } of links) if (child === table && parent !== table && !sorted.has(parent)) place(parent);
    sorted.add(table);
  };
  tables.forEach(place);
  return [...sorted];
}

/** "51 tablas y 2062 filas": tiene que decir lo mismo al copiar y al restaurar. */
export const sizeOf = (data) => `${data.layout.length} tablas y ${Object.values(data.rows).reduce((sum, rows) => sum + rows.length, 0)} filas`;

/** Todo lo de Rumbo, de una sola foto. A la base le puede faltar una migración que este código ya trae: es justo cuándo se la copia. */
export async function snapshot() {
  const db = connect("DATABASE_URL");
  try {
    return await db.begin("isolation level repeatable read read only", async (tx) => {
      const applied = await appliedIn(tx);
      const unknown = applied.find((name) => !migrations.includes(name));
      need(!unknown, `la base tiene una migración que este código no (${unknown}). Actualizalo y probá de nuevo.`);
      const layout = await schema(tx, tablesOf(applied));
      const rows = {};
      for (const { table, fields } of layout) {
        // Formato de texto de Postgres, sin redondear fechas, importes o bigint en JS.
        rows[table] = await tx.unsafe(`select ${fields.map((f) => `"${f.name}"::text`).join(",")} from public.${table}`).values();
      }
      let next = null;
      if (rows.event_actions) [{ next }] = await tx`select (last_value + is_called::int)::text as next from public.event_actions_id_seq`;
      return { version: 1, migrations: applied, layout, rows, next };
    });
  } finally {
    await db.end();
  }
}

/** La carga en un Postgres vacío de esta máquina, al que le arma las tablas con las mismas migraciones. Es una sola transacción: entra todo o no cambia nada. */
export async function restore(data) {
  const unknown = data.migrations.find((name) => !migrations.includes(name));
  need(data.version === 1 && !unknown, `la copia es de un código más nuevo que este${unknown ? ` (${unknown})` : ""}.`);
  const tables = tablesOf(data.migrations);
  const db = connect("RUMBO_RESTORE_URL");
  try {
    await db.begin(async (tx) => {
      await tx`set local search_path = public`;
      await tx`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
      await tx`lock table schema_migrations in access exclusive mode nowait`;
      const applied = await appliedIn(tx);
      need(applied.every((name) => data.migrations.includes(name)), "la base de destino tiene migraciones que la copia no. Levantá una nueva.");
      const present = (await tx`select tablename from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'`).map((row) => row.tablename);
      need(present.every((name) => tables.includes(name)), "la base de destino tiene tablas de otra cosa. Levantá una nueva.");
      if (present.length > 0) await tx.unsafe(`lock table ${present.join(",")} in access exclusive mode nowait`);
      for (const table of present) need((await tx.unsafe(`select 1 from ${table} limit 1`)).length === 0, "la base de destino ya tiene datos. Levantá una nueva.");
      for (const name of data.migrations.filter((name) => !applied.includes(name))) {
        await tx.unsafe(sqlOf(name)).simple();
        await tx`insert into schema_migrations (name) values (${name})`;
      }
      const order = await byDependency(tx, tables);
      const layout = await schema(tx, tables);
      need(isDeepStrictEqual(data.layout, layout), "las tablas de la copia no son las que arman estas migraciones.");
      for (const table of order) {
        // Identificadores y tipos del esquema local; del archivo solo llegan parámetros.
        const { fields } = layout.find((part) => part.table === table);
        const into = `insert into public.${table} (${fields.map((f) => `"${f.name}"`).join(",")}) values (${fields.map((f, i) => `$${i + 1}::text::${f.type}`).join(",")})`;
        for (const row of data.rows[table]) await tx.unsafe(into, row);
      }
      if (data.next) {
        // RESTART es transaccional, a diferencia de setval. También cubre ids asignados a mano.
        const [{ next }] = await tx`select greatest(${data.next}::bigint, max(id) + 1)::text as next from public.event_actions`;
        await tx.unsafe(`alter table public.event_actions alter column id restart with ${next}`);
      }
    });
  } finally {
    await db.end();
  }
}
