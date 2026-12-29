// Saca de las cifras del equipo (/metricas) los eventos que no son de verdad. Las muestras que ya estaban en la base se reconocen solas: no
// tienen una cuenta dueña, y sin cuenta solo crean eventos los guiones de esta carpeta y quien tiene la clave de la casa (RUMBO_CREATE_KEY).
// Un ensayo que el equipo hizo con su cuenta, o un evento que no se hizo, hay que nombrarlo. Las muestras nuevas ya nacen afuera.
//
//   node scripts/metricas-muestras.mjs              muestra todos los que cuentan, y no toca nada
//   node scripts/metricas-muestras.mjs --aplicar    saca los que no tienen cuenta dueña, con las visitas que se les habían contado
//     --menos=a,b      deja contando a los de esas direcciones, si alguno es de verdad
//     --tambien=a,b    saca además a los de esas, aunque tengan una cuenta dueña
//
// Usa la misma base que pnpm db:migrate: con DATABASE_URL es ese Postgres, aunque no estén las demás variables de la app. Lo que no dice la
// terminal sale de .env.local, y si ahí tampoco hay ninguna, es la de este clon. Lo primero que dice es cuál. Va después de las migraciones 038 y
// 039, y antes de prender el borrado de datos: el primer borrado deja fija la cantidad de personas de cada día que ya pasó, y desde ahí sacar un
// evento no la cambia.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { stationCodesExpireAt } from "../src/lib/station-code.ts";
import { leaveOut, listCounted } from "./lib/muestra.mjs";

export const HELP = `node scripts/metricas-muestras.mjs [--aplicar] [--menos=slug,slug] [--tambien=slug,slug]

Lists the events that count in the team metrics. The ones with no owner account are the samples that were there before.
Without --aplicar nothing changes. With it, the samples stop counting and the page counts they had are removed.
--menos keeps counting the ones you name, in case one of them is a real event.
--tambien also takes out the ones you name that have an owner account: a rehearsal, or an event that never happened.
The database is the one of DATABASE_URL, as in pnpm db:migrate.`;

/** Con DATABASE_URL y sin decir qué motor, es Postgres. */
const preferPostgres = () => {
  if (process.env.DATABASE_URL) process.env.RUMBO_REPO ||= "postgres";
};

async function openDatabase() {
  const { APP_DIR, ENV_PATH } = await import("./lib/env.mjs");
  const { rehearsalConfigured } = await import("../src/server/base/ensayo.ts");
  process.chdir(APP_DIR);
  // Lo que se puso en la terminal manda: si ahí hay una base, el archivo ya no la cambia.
  preferPostgres();
  if (!rehearsalConfigured() && existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
  preferPostgres();
  const { closeDb, dataEngine, getDb } = await import("../src/server/base/index.ts");
  const { DATABASE_URL } = process.env;
  if (DATABASE_URL && dataEngine() === "postgres") {
    // El error de una dirección que no se entiende la trae entera, con la clave: se dice acá, sin mostrarla.
    const target = URL.parse(DATABASE_URL);
    if (!target) throw new Error("DATABASE_URL is not a Postgres connection string (postgres://user:password@server:port/database)");
    const { plainSecrets } = await import("../src/server/base/cifrado.ts");
    const { openPostgres } = await import("../src/server/base/postgres.ts");
    const db = openPostgres(DATABASE_URL, plainSecrets);
    return { db, close: () => db.close(), name: `${target.hostname}:${target.port || 5432}${target.pathname}` };
  }
  const { dataDir } = await import("../src/server/env.ts");
  const db = getDb();
  return { db, close: closeDb, name: db.engine === "sqlite" ? join(dataDir(), "rumbo.db") : db.engine };
}

function isOver({ starts_at: startsAt, ends_at: endsAt }) {
  return Date.now() >= (endsAt ? Date.parse(endsAt) : stationCodesExpireAt({ startsAt, endsAt: null }));
}

export async function main(args, { open = openDatabase, say = console.log, complain = console.error } = {}) {
  const unknown = args.filter((arg) => arg !== "--aplicar" && !/^--(menos|tambien)=[a-z0-9-]+(,[a-z0-9-]+)*$/.test(arg));
  if (unknown.length > 0) {
    const asked = args.length === 1 && args[0] === "--help";
    (asked ? say : complain)(HELP);
    return asked ? 0 : 2;
  }
  const named = (option) => args.filter((arg) => arg.startsWith(option)).flatMap((arg) => arg.slice(option.length).split(","));
  const kept = named("--menos="), added = named("--tambien=");
  const { db, close, name } = await open();
  try {
    const events = await listCounted(db);
    say(`Database: ${name}`);
    const missing = [...kept, ...added].filter((slug) => !events.some((event) => event.slug === slug));
    if (missing.length > 0) {
      complain(`Not in the list: ${missing.join(", ")}. Nothing was changed.`);
      return 2;
    }
    const goesOut = ({ slug, owned }) => (owned ? added.includes(slug) : !kept.includes(slug));
    const show = (event) => {
      const { slug, name: title, published, passes, created_at: createdAt } = event;
      const facts = [`"${title}"`, published ? "published" : "draft", `${passes} passes`, `created ${String(createdAt).slice(0, 10)}`, ...(isOver(event) ? ["already over"] : [])];
      say(`  /e/${slug}  ${facts.join(", ")}${goesOut(event) ? "" : " (stays)"}`);
    };
    const samples = events.filter(({ owned }) => !owned), others = events.filter(({ owned }) => owned);
    say(samples.length > 0 ? `Events without an owner account: ${samples.length}. To keep one that is real: --menos=slug` : `No event without an owner account counts in ${name}.`);
    samples.forEach(show);
    if (others.length > 0) say(`Events made with an account: ${others.length}. To take one out, like a rehearsal: --tambien=slug`);
    others.forEach(show);

    const out = events.filter(goesOut);
    if (args.includes("--aplicar")) say(`Out of the team metrics: ${await leaveOut(db, out.map(({ id }) => id))}. Still counting: ${events.length - out.length}`);
    else say(`Nothing was changed. With --aplicar, ${out.length} would stop counting.`);
    return 0;
  } catch (error) {
    if (!/counts_in_metrics|metric_counts/.test(String(error?.message))) throw error;
    complain("This database does not have the metrics yet. Apply migrations 038 and 039 first (pnpm db:migrate).");
    return 2;
  } finally {
    await close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
