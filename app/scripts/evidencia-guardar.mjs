import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { APP_DIR } from "./lib/env.mjs";
import { closeDb } from "../src/server/base/index.ts";
import { saveEvidence } from "../src/server/evidencia.ts";

const usage = `node scripts/evidencia-guardar.mjs --evento <slug> --archivo <evidencia.json> [--reinicio-confirmado <UTC>]
Guarda recibos locales. Indicá la fecha UTC solo tras confirmar el reinicio de la red de prueba.
Save local receipts. Supply the UTC timestamp only after confirming the test network reset.`;

async function run() {
  const option = { type: "string", multiple: true };
  let values;
  try {
    ({ values } = parseArgs({ options: { evento: option, archivo: option, "reinicio-confirmado": option, help: { type: "boolean", short: "h" } } }));
  } catch {
    // No repetir argumentos privados.
  }
  const { evento = [], archivo = [], "reinicio-confirmado": reset = [], help } = values ?? {};
  if (help) return console.log(usage);
  if (evento.length !== 1 || !evento[0].trim() || archivo.length !== 1 || !archivo[0].trim() || reset.length > 1) {
    process.exitCode = 1;
    return console.error(usage);
  }
  const data = JSON.parse(readFileSync(archivo[0], "utf8"));
  process.chdir(APP_DIR);
  const count = await saveEvidence(evento[0], data, reset[0]);
  console.log(`Recibos guardados / Receipts saved: ${count}.`);
}

try {
  await run();
} catch {
  process.exitCode = 1;
  console.error("Revisá la base, el evento, el archivo y la fecha. / Check the database, event, file and timestamp.");
} finally {
  await closeDb();
}
