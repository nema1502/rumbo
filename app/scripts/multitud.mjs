// Mucha gente que se inscribe en el mismo momento, y después una sola puerta para todos, en la red de prueba y sin pedir
// ninguna llave:
//
//   node scripts/multitud.mjs                 (o pnpm crowd) veinte personas
//   node scripts/multitud.mjs --people 8      otra cantidad
//   node scripts/multitud.mjs --channels 1    todo por una sola cuenta, de a una: como era antes
//   node scripts/multitud.mjs --spares 0      sin cuentas de repuesto: a cada persona se la crea friendbot, como era antes
//
// Usa el mismo código del servidor que el formulario: a cada persona le da su cuenta, la anota en el contrato y le
// guarda su credencial. Dice a qué segundo terminó cada una y en qué ledger entró. Al final lee del contrato que cada
// cuenta tiene su pase, y que no hay dos con el mismo número.
//
// Después, la puerta: un solo celular lee todas las credenciales de corrido y manda su cola como el escáner, a las mismas
// rutas (/api/scan/open y /api/scan/sync) y de a cuantas le diga el servidor. Dice a qué segundo supo el celular que cada
// una entró, y al final el contrato tiene que tener adentro exactamente a esas personas.
//
// Las cuentas nacen acá y se olvidan al terminar. La base es una carpeta temporal que se borra: no
// lee .env.local ni toca data/. Sale con error si algo no dio lo esperado. La salida va en inglés, como la de pnpm demo
// y pnpm verify.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";

const USO = `Usage: pnpm crowd [--people 20] [--channels 8] [--spares 40]
  --people    how many sign up at once and then go through one door, from 2 to 50
  --channels  how many accounts the server sends with, from 1 to 16 (1: one transaction at a time)
  --spares    how many accounts wait ready for them, from 0 to 100 (0: friendbot creates each one when they arrive)`;
function leerOpciones() {
  try {
    const { values } = parseArgs({ options: { people: { type: "string", default: "20" }, channels: { type: "string", default: "8" }, spares: { type: "string", default: "40" }, help: { type: "boolean" } } });
    if (values.help) {
      console.log(USO);
      process.exit(0);
    }
    const [people, channels, spares] = [values.people, values.channels, values.spares].map(Number);
    const between = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
    if (between(people, 2, 50) && between(channels, 1, 16) && between(spares, 0, 100)) return { people, channels, spares };
  } catch {
    // Una opción que no existe: se muestra el uso.
  }
  console.error(USO);
  process.exit(2);
}
const { people, channels, spares } = leerOpciones();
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
  STELLAR_SPARE_ACCOUNTS: String(spares),
});

const { accountExists, fundWithFriendbot, getRpc, rumboPass } = await import("../src/server/stellar.ts");
const { channelCount, channelKey } = await import("../src/server/canales.ts");
const { countSpares } = await import("../src/server/cuentas-listas.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { closeDb } = await import("../src/server/base/index.ts");
const { explorerUrl } = await import("../src/server/explorador.ts");
const { ensureTicketTypeContract } = await import("../src/server/kit/publicar.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { buildPrintedPayload } = await import("../src/server/qr.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { SYNC_BATCH_SIZE, nextBatchSize } = await import("../src/lib/escaner-api.ts");
const { abrirCola, nuevaEntrada } = await import("../src/lib/cola.ts");
// Las rutas importan con "@/", que resuelve Next: acá lo resuelve lo mismo que en las pruebas.
register("../tests/lib/alias.mjs", import.meta.url);
const { POST: abrirPuesto } = await import("../src/app/api/scan/open/route.ts");
const { POST: sincronizar } = await import("../src/app/api/scan/sync/route.ts");
globalThis.__rumboMailer = { kind: "none", send: async () => ({ id: null, outcome: "not_configured" }) };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const enQueLedgers = (ledgers) => {
  const porLedger = new Map();
  for (const ledger of ledgers) porLedger.set(ledger, (porLedger.get(ledger) ?? 0) + 1);
  if (porLedger.size > 1 && porLedger.size === ledgers.length) return `${porLedger.size} ledgers, one in each`;
  return `${plural(porLedger.size, "ledger", "ledgers")}: ${[...porLedger].sort(([a], [b]) => a - b).map(([ledger, n]) => `${n} in ${ledger}`).join(", ")}`;
};

async function pedir(ruta, body) {
  const respuesta = await ruta(new Request("http://localhost/api/scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  const datos = await respuesta.json();
  if (respuesta.status !== 200) throw new Error(`the scanner's request was refused: ${respuesta.status}, ${datos.error}`);
  return datos;
}

/** Un solo celular en la puerta, con toda la gente ya en la fila. Devuelve a qué segundo terminó de mandar su cola. */
async function puerta(event, contrato, gente) {
  const repo = getRepo();
  const code = (await ensureStationCodes(event, repo)).find((c) => c.kind === "gate").code;
  const { session, station } = await pedir(abrirPuesto, { code, scannerId: "one-phone" });
  const llaves = await getEventQrKeys(event.id);
  const cola = await abrirCola();
  for (const { passId } of gente) {
    await cola.add(nuevaEntrada({ eventId: event.id, stationId: station.id, code, token: session.token, action: "checkin", passId, benefitId: null, scannerId: "one-phone", qr: buildPrintedPayload(passId, llaves) }));
  }
  console.log(`\n  Now the door. One phone has read the ${people} passes and sends its queue, as the scanner does.\n`);

  const inicio = Date.now();
  const segundos = () => (Date.now() - inicio) / 1000;
  const quien = new Map(gente.map((g) => [g.passId, g]));
  const ledgers = [];
  let porLote = SYNC_BATCH_SIZE;
  let ultima = 0;
  let hash = null;
  for (let pedidos = 0, pendientes; (pendientes = await cola.listPending(event.id)).length > 0; pedidos++) {
    if (pedidos > people * 3) throw new Error(`${pendientes.length} check-ins never reached the network`);
    const lote = pendientes.slice(0, porLote);
    const respuesta = await pedir(sincronizar, { token: session.token, snapshot: false, items: lote });
    const { results } = respuesta;
    ultima = segundos();
    porLote = nextBatchSize(porLote, respuesta);
    for (const r of results) {
      const { name } = quien.get(lote.find((e) => e.clientId === r.clientId).passId);
      if (r.status === "retry") {
        console.log(`  [${ultima.toFixed(1).padStart(5)} s] ${name}: the network did not confirm it, the phone tries again (${r.error})`);
        continue;
      }
      if (r.status !== "synced") throw new Error(`${name} did not check in: ${r.status}, ${r.error}`);
      await cola.update(r.clientId, { status: "synced", txHash: r.txHash });
      const { ledger } = await getRpc().getTransaction(r.txHash);
      ledgers.push(ledger);
      hash ??= r.txHash;
      console.log(`  [${ultima.toFixed(1).padStart(5)} s] ${name} is in, in ledger ${ledger}`);
    }
    if (results.every((r) => r.status === "retry")) await sleep(5000);
  }
  console.log(`\n  The whole queue took ${ultima.toFixed(1)} s with one phone: ${Math.round((people * 60) / ultima)} people per minute, up to ${porLote} at a time.`);
  console.log(`  They went into ${enQueLedgers(ledgers)}.`);
  console.log(`  One of those transactions: ${explorerUrl("testnet", "tx", hash)}`);

  // Otra vez el contrato: adentro están esas cuentas y ninguna más.
  const adentro = await rumboPass.attendees(contrato);
  if ([...adentro].sort().join() !== gente.map((g) => g.account).sort().join()) throw new Error(`the contract has ${adentro.length} people inside, and they had to be exactly these ${people}`);
  return ultima;
}

async function main() {
  console.log(`${people} people sign up for the same event at the same moment, and then go through one door, on the Stellar testnet. Everything is new: the accounts and the contract.`);
  await fundWithFriendbot(cuenta);

  const repo = getRepo();
  const { id: eventId } = await repo.createEvent({ slug: "multitud", name: "A crowd", startsAt: new Date().toISOString(), place: "Santa Cruz de la Sierra", organizerName: "The community", capacity: people });
  const event = await repo.updateEvent(eventId, { published: true });
  const ticket = await repo.createTicketType({ eventId, name: "Registration", priceUsdc: 0 });
  // Lo que hace "Publicar": crea el contrato y, de paso, los canales y las cuentas de repuesto.
  const contrato = await ensureTicketTypeContract(repo, event, ticket);
  console.log(`\n  The event is published, with its own contract:\n  ${explorerUrl("testnet", "contract", contrato)}`);

  const canales = Array.from({ length: channelCount() }, (_, n) => channelKey(servidor, n).publicKey());
  for (let i = 0; i < 40 && !(await Promise.all(canales.map(accountExists))).every(Boolean); i++) await sleep(1000);
  console.log(canales.length > 0 ? `  The server sends with ${canales.length} accounts that take turns.` : "  The server sends with one account, so one transaction at a time.");

  for (let i = 0; i < 40 && (await countSpares()) < spares; i++) await sleep(1000);
  const esperan = await countSpares();
  if (esperan < spares) throw new Error(`only ${esperan} of the ${spares} spare accounts are ready`);
  console.log(spares > 0 ? `  ${plural(spares, "account is", "accounts are")} already on the network, waiting for whoever comes.` : "  No account is ready: friendbot creates each one when its person arrives.");

  console.log(`\n  Go. The clock starts for everybody at once, and counts getting each person their account too.\n`);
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
      return { at, ledger, name, number: alta.chainNumber, passId: alta.pass.id, account: alta.pass.account, hash: alta.txHash };
    }),
  );
  const listas = finales.filter(Boolean);
  if (listas.length !== people) throw new Error(`${people - listas.length} of ${people} did not get their pass`);

  const tiempos = listas.map((f) => f.at).sort((a, b) => a - b);
  console.log(`\n  The first one finished at ${tiempos[0].toFixed(1)} s and the last one at ${tiempos.at(-1).toFixed(1)} s.`);
  console.log(`  They went into ${enQueLedgers(listas.map((f) => f.ledger))}.`);
  console.log(`  One of those transactions: ${explorerUrl("testnet", "tx", listas[0].hash)}`);

  // El contrato, no nuestra base: cada cuenta con su pase, y los números del 1 al último sin repetir.
  const [{ issued }, ...pases] = await Promise.all([rumboPass.info(contrato), ...listas.map((f) => rumboPass.status(contrato, f.account))]);
  const numeros = pases.map((p) => p.number).sort((a, b) => a - b);
  if (issued !== people) throw new Error(`the contract issued ${issued} passes, and it had to be ${people}`);
  if (!pases.every((p, i) => p.has_pass && p.number === listas[i].number)) throw new Error("the contract and the server do not agree on somebody's pass");
  if (numeros.some((n, i) => n !== i + 1)) throw new Error(`the numbers are not 1 to ${people}, each one once: ${numeros.join(", ")}`);

  const enLaPuerta = await puerta(event, contrato, listas);
  console.log(`\nALL AS EXPECTED: the contract has ${people} passes, numbered 1 to ${people}, no number twice, and exactly those ${people} people inside.`);
  console.log(`Last sign-up at ${tiempos.at(-1).toFixed(1)} seconds. With one phone at the door, last check-in at ${enLaPuerta.toFixed(1)} seconds.`);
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
