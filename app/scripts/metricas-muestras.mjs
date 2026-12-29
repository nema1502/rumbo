// Saca de las cifras del equipo (/metricas) los eventos de muestra que ya estaban en la base: los que no tienen una cuenta dueña. Sin
// cuenta solo los crean los guiones de esta carpeta y quien tiene la clave de la casa (RUMBO_CREATE_KEY). Los nuevos ya nacen afuera.
//
//   node scripts/metricas-muestras.mjs                         muestra la lista, y no toca nada
//   node scripts/metricas-muestras.mjs --aplicar               muestra la lista y los saca, con las visitas que se les habían contado
//   node scripts/metricas-muestras.mjs --aplicar --menos=a,b   lo mismo, y deja contando a los de esas direcciones
//
// Usa la base del entorno o, si no hay ninguna, la de .env.local. Va después de las migraciones 038 y 039, y antes de prender el borrado de
// datos: el primer borrado deja fija la cantidad de personas de cada día que ya pasó, y desde ahí sacar un evento no la cambia.
import { pathToFileURL } from "node:url";
import { leaveOut, listOwnerless } from "./lib/muestra.mjs";

export const HELP = `node scripts/metricas-muestras.mjs [--aplicar] [--menos=slug,slug]

Lists the events with no owner account that count in the team metrics: they are the samples that were there before.
Without --aplicar nothing changes. With it, they stop counting and the page counts they had are removed.
--menos keeps counting the ones you name, in case one of them is a real event.`;

async function openDatabase() {
  const { APP_DIR, loadEnv } = await import("./lib/env.mjs");
  process.chdir(APP_DIR);
  if (!process.env.RUMBO_REPO && !process.env.DATABASE_URL) loadEnv();
  const { closeDb, getDb } = await import("../src/server/base/index.ts");
  return { db: getDb(), close: closeDb };
}

/** De qué base se trata, sin el usuario ni la clave. */
function nameOf({ engine }) {
  if (engine !== "postgres") return engine;
  const { hostname, port, pathname } = new URL(process.env.DATABASE_URL);
  return `postgres, ${hostname}:${port || 5432}${pathname}`;
}

export async function main(args, { open = openDatabase, say = console.log, complain = console.error } = {}) {
  const unknown = args.filter((arg) => arg !== "--aplicar" && !/^--menos=[a-z0-9-]+(,[a-z0-9-]+)*$/.test(arg));
  if (unknown.length > 0) {
    const asked = args.length === 1 && args[0] === "--help";
    (asked ? say : complain)(HELP);
    return asked ? 0 : 2;
  }
  const kept = args.filter((arg) => arg !== "--aplicar").flatMap((arg) => arg.slice("--menos=".length).split(","));
  const { db, close } = await open();
  try {
    const events = await listOwnerless(db);
    say(`Database: ${nameOf(db)}`);
    const missing = kept.filter((slug) => !events.some((event) => event.slug === slug));
    if (missing.length > 0) {
      complain(`Not in the list: ${missing.join(", ")}. Nothing was changed.`);
      return 2;
    }
    if (events.length === 0) {
      say("No event without an owner account counts in the team metrics.");
      return 0;
    }
    say(`Events without an owner account that count in the team metrics: ${events.length}`);
    for (const { slug, name, published, passes, created_at: createdAt } of events) {
      say(`  /e/${slug}  "${name}", ${published ? "published" : "draft"}, ${passes} passes, created ${String(createdAt).slice(0, 10)}${kept.includes(slug) ? " (stays)" : ""}`);
    }
    if (!args.includes("--aplicar")) {
      say("Nothing was changed. If they are all samples, run it again with --aplicar. To keep one: --menos=slug");
      return 0;
    }
    const out = events.filter(({ slug }) => !kept.includes(slug));
    say(`Out of the team metrics: ${await leaveOut(db, out.map(({ id }) => id))}`);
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
