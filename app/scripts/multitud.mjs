// Mucha gente que se inscribe en el mismo momento, en la red de prueba y sin pedir ninguna llave:
//
//   node scripts/multitud.mjs                 (o pnpm crowd) veinte personas
//   node scripts/multitud.mjs --people 8      otra cantidad
//   node scripts/multitud.mjs --channels 1    todo por una sola cuenta, de a una: como era antes
//
// Usa el mismo código del servidor que el formulario: a cada persona le crea su cuenta, la anota en el contrato y le
// guarda su credencial. Dice a qué segundo terminó cada una y en qué ledger entró. Al final lee del contrato que cada
// cuenta tiene su pase, y que no hay dos con el mismo número.
//
// Las cuentas nacen acá, las fondea friendbot y se olvidan al terminar. La base es una carpeta temporal que se borra: no
// lee .env.local ni toca data/. Sale con error si algo no dio lo esperado. La salida va en inglés, como la de pnpm demo
// y pnpm verify.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";

const USO = "Usage: pnpm crowd [--people 20] [--channels 8]\n  --people    how many sign up at once, from 2 to 50\n  --channels  how many accounts the server sends with, from 1 to 16 (1: one transaction at a time)";
function leerOpciones() {
  try {
    const { values } = parseArgs({ options: { people: { type: "string", default: "20" }, channels: { type: "string", default: "8" }, help: { type: "boolean" } } });
    if (values.help) {
      console.log(USO);
      process.exit(0);
    }
    const [people, channels] = [Number(values.people), Number(values.channels)];
    if (Number.isInteger(people) && people >= 2 && people <= 50 && Number.isInteger(channels) && channels >= 1 && channels <= 16) return { people, channels };
  } catch {
    // Una opción que no existe: se muestra el uso.
  }
  console.error(USO);
  process.exit(2);
}
const { people, channels } = leerOpciones();
process.chdir(APP_DIR);

// Una sola cuenta nueva hace de servidor, de puerta y de quien organiza. Del despliegue de muestra sale solo qué código
// de contrato usar.
const datos = mkdtempSync(join(tmpdir(), "rumbo-multitud-"));
const servidor = Keypair.random();
const cuenta = servidor.publicKey();
const { wasmHash, asset } = JSON.parse(readFileSync("../contracts/rumbo-pass/deploy/testnet.json", "utf8"));
writeFileSync(join(datos, "despliegue.json"), JSON.stringify({ wasmHash, asset, accounts: { organizer: cuenta, treasury: cuenta, gate: cuenta, sponsor: cuenta }, events: {} }));
for (const name of Object.keys(process.env)) if (/^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(name)) delete process.env[name];
Object.assign(process.env, {
  RUMBO_REPO: "sqlite",
  RUMBO_DATA_DIR: datos,
  RUMBO_DEPLOY_JSON: join(datos, "despliegue.json"),
  STELLAR_NETWORK: "testnet",
  STELLAR_SPONSOR_SECRET: servidor.secret(),
  STELLAR_CHANNELS: String(channels),
});

const { accountExists, fundWithFriendbot, getRpc, rumboPass } = await import("../src/server/stellar.ts");
const { channelCount, channelKey } = await import("../src/server/canales.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { closeDb } = await import("../src/server/base/index.ts");
const { explorerUrl } = await import("../src/server/explorador.ts");
const { ensureTicketTypeContract } = await import("../src/server/kit/publicar.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "sin-correo" }) };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function main() {
  console.log(`${people} people sign up for the same event at the same moment, on the Stellar testnet. Everything is new: the accounts and the contract.`);
  await fundWithFriendbot(cuenta);

  const repo = getRepo();
  const { id: eventId } = await repo.createEvent({ slug: "multitud", name: "A crowd", startsAt: new Date().toISOString(), place: "Santa Cruz de la Sierra", organizerName: "The community", capacity: people });
  const event = await repo.updateEvent(eventId, { published: true });
  const ticket = await repo.createTicketType({ eventId, name: "Registration", priceUsdc: 0 });
  // Lo que hace "Publicar": crea el contrato y, de paso, los canales.
  const contrato = await ensureTicketTypeContract(repo, event, ticket);
  console.log(`\n  The event is published, with its own contract:\n  ${explorerUrl("testnet", "contract", contrato)}`);

  const canales = Array.from({ length: channelCount() }, (_, n) => channelKey(servidor, n).publicKey());
  for (let i = 0; i < 40 && !(await Promise.all(canales.map(accountExists))).every(Boolean); i++) await sleep(1000);
  console.log(canales.length > 0 ? `  The server sends with ${canales.length} accounts that take turns.` : "  The server sends with one account, so one transaction at a time.");

  console.log(`\n  Go. The clock starts for everybody at once, and counts creating the account of each person too.\n`);
  const inicio = Date.now();
  const segundos = () => (Date.now() - inicio) / 1000;
  const finales = await Promise.all(
    Array.from({ length: people }, async (_, i) => {
      const name = `Person ${String(i + 1).padStart(2, "0")}`;
      const alta = await registerForEvent({ slug: event.slug, ticketTypeId: ticket.id, name, email: `person${i + 1}@example.com`, lang: "en", clientKey: `person-${i + 1}` }).catch((error) => ({ kind: "failed", reason: error?.message ?? String(error) }));
      const at = segundos();
      if (alta.kind !== "created") {
        console.log(`  [${at.toFixed(1).padStart(5)} s] ${name}: NOT REGISTERED, ${[alta.reason ?? alta.kind, alta.detail].filter(Boolean).join(", ")}`);
        return null;
      }
      const { ledger } = await getRpc().getTransaction(alta.txHash);
      console.log(`  [${at.toFixed(1).padStart(5)} s] ${name} has pass number ${String(alta.chainNumber).padStart(2)}, in ledger ${ledger}`);
      return { at, ledger, number: alta.chainNumber, account: alta.pass.account, hash: alta.txHash };
    }),
  );
  const listas = finales.filter(Boolean);
  if (listas.length !== people) throw new Error(`${people - listas.length} of ${people} did not get their pass`);

  const tiempos = listas.map((f) => f.at).sort((a, b) => a - b);
  const porLedger = new Map();
  for (const { ledger } of listas) porLedger.set(ledger, (porLedger.get(ledger) ?? 0) + 1);
  console.log(`\n  The first one finished at ${tiempos[0].toFixed(1)} s and the last one at ${tiempos.at(-1).toFixed(1)} s.`);
  console.log(`  They went into ${plural(porLedger.size, "ledger", "ledgers")}: ${[...porLedger].sort(([a], [b]) => a - b).map(([ledger, n]) => `${n} in ${ledger}`).join(", ")}.`);
  console.log(`  One of those transactions: ${explorerUrl("testnet", "tx", listas[0].hash)}`);

  // El contrato, no nuestra base: cada cuenta con su pase, y los números del 1 al último sin repetir.
  const [{ issued }, ...pases] = await Promise.all([rumboPass.info(contrato), ...listas.map((f) => rumboPass.status(contrato, f.account))]);
  const numeros = pases.map((p) => p.number).sort((a, b) => a - b);
  if (issued !== people) throw new Error(`the contract issued ${issued} passes, and it had to be ${people}`);
  if (!pases.every((p, i) => p.has_pass && p.number === listas[i].number)) throw new Error("the contract and the server do not agree on somebody's pass");
  if (numeros.some((n, i) => n !== i + 1)) throw new Error(`the numbers are not 1 to ${people}, each one once: ${numeros.join(", ")}`);
  console.log(`\nALL AS EXPECTED: the contract has ${people} passes, numbered 1 to ${people}, no number twice. Last person served at ${tiempos.at(-1).toFixed(1)} seconds.`);
}

let failed = null;
try {
  await main();
} catch (error) {
  failed = error;
  console.error(`\nIt did not work: ${error?.message ?? error}`);
}
await closeDb().catch(() => undefined);
try {
  rmSync(datos, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch {
  // En Windows la base puede quedar tomada un momento más: es una carpeta temporal sin nada de nadie.
}
process.exit(failed ? 1 : 0);
