// Arma el evento de práctica de /auspiciar, donde cualquiera pone 5 USDC de prueba con la llave de su celular: su puerta, las entradas de
// su gente inventada, la cuenta de quien organiza y el USDC que se reparte. Sin él, la app no ofrece el juego.
//
//   node scripts/evento-practica.mjs [--new]        (o pnpm practice)
//
// Se puede correr las veces que haga falta, contra cualquier base: lo que ya está no se crea ni se paga de nuevo, y si se cortó a la
// mitad sigue desde ahí. El evento dura cien días; cuando le quedan menos de dos semanas, volver a correrlo arma otro. Usa lo que esté en
// el entorno o, si no hay nada cargado, .env.local, y solo la red de prueba. La primera vez tarda menos de un minuto. En Postgres hace
// falta la migración 044 (pnpm db:migrate). Con la app corriendo sobre SQLite manda con una cuenta propia y nueva.
// Con --new arma otro aunque haya uno: es lo que hace falta cuando la red de prueba se reinicia y borra todo lo que tenía.
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR, demoBase, loadEnv } from "./lib/env.mjs";

process.chdir(APP_DIR);
if (!process.env.STELLAR_SPONSOR_SECRET) loadEnv();
// En SQLite dos procesos no se pueden turnar una cuenta: si la app está prendida, este paga con la suya. Las llaves del evento salen de la
// cuenta de la puerta, que es la de siempre.
const isShared = process.argv.includes("--app-running") || ((process.env.RUMBO_REPO || "sqlite") === "sqlite" && demoBase() !== null);
if (isShared) {
  process.env.STELLAR_GATE_SECRET ||= process.env.STELLAR_SPONSOR_SECRET;
  process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
}

const { closeDb } = await import("../src/server/base/index.ts");
const { solanaEnabled } = await import("../src/server/solana/index.ts");
const { fundWithFriendbot, getSponsor } = await import("../src/server/stellar.ts");
const { ensurePractice } = await import("../src/server/presencia/celular/armar-practica.ts");
const { practiceEvent } = await import("../src/server/presencia/celular/practica.ts");
const { getEventGate } = await import("../src/server/presencia/tablas.ts");

const startedAt = Date.now();
try {
  if (solanaEnabled()) throw new Error("this event only exists on Stellar, and RUMBO_CHAIN says solana");
  if (isShared) await fundWithFriendbot(getSponsor().publicKey());
  const event = await ensurePractice((what) => console.log(`  ${what}`), { isFresh: process.argv.includes("--new") });
  if (!(await practiceEvent())) throw new Error("it is there, and the app does not see it: check that STELLAR_GATE_SECRET is the one the app uses");
  const { contractId, closesAt } = await getEventGate(event.id);
  console.log(`Ready in ${Math.round((Date.now() - startedAt) / 1000)} s. Anyone can put in 5 test USDC at /auspiciar, until ${closesAt.slice(0, 10)}`);
  console.log(`  The gate: https://stellar.expert/explorer/testnet/contract/${contractId}`);
} catch (error) {
  console.error(`It did not finish: ${error?.message ?? error}\nRun it again: it continues from where it was.`);
  process.exitCode = 1;
}
await closeDb();
