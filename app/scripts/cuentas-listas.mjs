// Junta cuentas de repuesto a mano, por ejemplo antes de un evento (src/server/cuentas-listas.ts):
//
//   pnpm spares              hasta las que el servidor junta solo: 40, o lo que diga STELLAR_SPARE_ACCOUNTS
//   pnpm spares --to 200     hasta esa cantidad, si se espera a mucha gente en el mismo momento
//
// Usa la base y la cuenta patrocinadora del entorno y, lo que falte ahí, de app/.env.local. Se puede correr con el servidor
// andando y las veces que haga falta: solo crea las que faltan. Antes saca las que la red ya no conoce, así que después de
// un reinicio de la red de prueba alcanza con correrlo. En Postgres hace falta la migración 036 (pnpm db:migrate).
// Nunca muestra una llave. La salida va en inglés, como la de pnpm demo y pnpm verify.
import { parseArgs } from "node:util";
import { APP_DIR, loadEnv } from "./lib/env.mjs";

process.chdir(APP_DIR);
loadEnv();
const { closeDb, dataEngine } = await import("../src/server/base/index.ts");
const { BUSY } = await import("../src/server/compartido.ts");
const { MAX_SPARES, countSpares, fillSpares, spareTarget, sparesReady } = await import("../src/server/cuentas-listas.ts");
const { solanaEnabled } = await import("../src/server/solana/index.ts");
const { getSponsor } = await import("../src/server/stellar.ts");

/** En qué base se guardan, sin la clave de la conexión. */
function where() {
  if (dataEngine() !== "postgres") return `the local database (${process.env.RUMBO_DATA_DIR || "./data"})`;
  const { hostname, pathname } = new URL(process.env.DATABASE_URL);
  return `the Postgres at ${hostname}${pathname}`;
}

async function main() {
  const { values } = parseArgs({ options: { to: { type: "string" } } });
  if (solanaEnabled()) throw new Error("RUMBO_CHAIN says solana, and there nobody needs an account created beforehand.");
  const target = values.to === undefined ? spareTarget() : Number(values.to);
  if (!Number.isInteger(target) || target < 1 || target > MAX_SPARES) throw new Error(`Say how many with --to, from 1 to ${MAX_SPARES}.`);
  if (!(await sparesReady())) throw new Error("The table for them is missing. Run pnpm db:migrate first (migration 036).");

  console.log(`Spare accounts for the next sign-ups, in ${where()}: ${await countSpares()}. Filling up to ${target}, paid by ${getSponsor().publicKey()}`);
  const started = Date.now();
  let created = await fillSpares(target, target);
  for (let i = 0; created === BUSY && i < 30; i++) {
    if (i === 0) console.log("The server is refilling them right now. Waiting for it...");
    await new Promise((resolve) => setTimeout(resolve, 2000));
    created = await fillSpares(target, target);
  }
  if (created === BUSY) throw new Error("The server has been refilling them for a minute. Try again in a moment.");
  console.log(`${await countSpares()} accounts ready: ${created} new, in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
}

try {
  await main();
} catch (error) {
  console.error(`It did not work: ${error?.message ?? error}`);
  process.exitCode = 1;
}
await closeDb();
