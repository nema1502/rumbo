// Guarda la evidencia de un evento antes de que la red de prueba se reinicie: lo que dicen sus contratos y cada transacción, sin
// nombres ni correos. Solo lee. MANUAL.md, "Guardar la evidencia de un evento".
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { describeForLog } from "../src/server/log.ts";
import { APP_DIR, ENV_PATH } from "./lib/env.mjs";
import { exportEvidence } from "./lib/evidencia.mjs";
import { final } from "./lib/patience.mjs";

const usage = `node scripts/evidencia.mjs --evento <slug> --salida <carpeta>
Guarda evidencia de Stellar testnet en evidencia.json, sin sobrescribir.
Save Stellar testnet evidence to evidencia.json without overwriting.`;

async function run() {
  let values;
  try {
    ({ values } = parseArgs({ options: {
      evento: { type: "string", multiple: true },
      salida: { type: "string", multiple: true },
      help: { type: "boolean", short: "h" },
    } }));
  } catch {
    // No repetir argumentos que puedan contener datos privados.
  }
  const { evento = [], salida = [], help } = values ?? {};
  if (help && evento.length <= 1 && salida.length <= 1) return console.log(usage);
  if (evento.length !== 1 || salida.length !== 1 || !evento[0].trim() || !salida[0].trim()) {
    process.exitCode = 1;
    return console.error(usage);
  }
  const output = resolve(salida[0]);
  process.chdir(APP_DIR);
  // loadEnv y openEvent pueden crear archivos o migrar la base.
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
  const { assertTestnet, getEnv, horizonUrl } = await import("../src/server/env.ts");
  const { solanaEnabled } = await import("../src/server/solana/index.ts");
  const { dataEngine, getDb, closeDb } = await import("../src/server/base/index.ts");
  const { rumboPass } = await import("../src/server/stellar.ts");
  assertTestnet();
  const engine = dataEngine();
  if (solanaEnabled() || engine === "pglite") throw new Error("solo se exporta de Stellar, y de una base SQLite o Postgres");
  const transaction = async (hash) => {
    const response = await fetch(`${horizonUrl()}/transactions/${hash}`, { signal: AbortSignal.timeout(30000) });
    // La que ya no está no aparece por insistir. Lo demás sí: la red, o que pida esperar.
    if (response.status === 404) throw final(`Horizon ya no tiene la transacción ${hash}`);
    if (!response.ok) throw Object.assign(new Error(`Horizon contestó ${response.status}`), { wait: Number(response.headers.get("retry-after")) || 0 });
    return response.json();
  };
  try {
    const source = engine === "sqlite" ? { file: resolve(getEnv("RUMBO_DATA_DIR", "./data"), "rumbo.db") } : { db: getDb() };
    const { issued, checkedIn, redeemed } = await exportEvidence({ ...source, slug: evento[0], output, chain: rumboPass, transaction, note: console.error });
    console.log(`Emitidas / Issued: ${issued}. Entradas / Checked in: ${checkedIn}. Canjes / Redeemed: ${redeemed}.`);
  } finally {
    await closeDb();
  }
}

try {
  await run();
} catch (error) {
  process.exitCode = 1;
  console.error(`No se guardó la evidencia / Evidence not saved: ${describeForLog(error)}`);
}
