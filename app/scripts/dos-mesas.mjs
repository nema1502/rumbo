// Dos mesas, la misma persona y el mismo instante, en la red de prueba y sin pedir ninguna llave:
//
//   node scripts/dos-mesas.mjs        (o pnpm race)
//
// En la app casi nunca llegan juntos a la red dos canjes iguales: el segundo se corta al simularlo. Acá se arman los dos
// antes de mandar ninguno: cada mesa manda con su propia cuenta, las dos transacciones están bien firmadas y la red las
// simuló como buenas. Salen a la vez, y es el contrato el que acepta una y rechaza la otra. Primero la entrada, después el almuerzo.
//
// Las cuentas nacen acá, las fondea friendbot y se olvidan al terminar. La base es una carpeta temporal que se borra: no
// lee .env.local ni toca data/. Tarda menos de un minuto. Sale con error si algo no dio lo esperado. La salida va en
// inglés, como la de pnpm demo y pnpm verify.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Address, authorizeEntry, Contract, Keypair, nativeToScVal, Operation, rpc as StellarRpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";

process.chdir(APP_DIR);
const T0 = Date.now();

// Una cuenta nueva hace de servidor, de puerta y de quien organiza, y cada mesa tiene la suya. Del despliegue de muestra
// sale solo qué código de contrato usar: el que compiló y firmó GitHub.
const datos = mkdtempSync(join(tmpdir(), "rumbo-dos-mesas-"));
const [puerta, mesaUno, mesaDos, ana] = Array.from({ length: 4 }, () => Keypair.random());
const cuenta = puerta.publicKey();
const { wasmHash, asset } = JSON.parse(readFileSync("../contracts/rumbo-pass/deploy/testnet.json", "utf8"));
writeFileSync(join(datos, "despliegue.json"), JSON.stringify({ wasmHash, asset, accounts: { organizer: cuenta, treasury: cuenta, gate: cuenta, sponsor: cuenta }, events: {} }));
for (const name of Object.keys(process.env)) if (/^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(name)) delete process.env[name];
Object.assign(process.env, { RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: datos, RUMBO_DEPLOY_JSON: join(datos, "despliegue.json"), STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: puerta.secret(), STELLAR_SPARE_ACCOUNTS: "0" });

const { ContractError, fundWithFriendbot, getRpc, NETWORK_PASSPHRASE, sendAndWait } = await import("../src/server/stellar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { closeDb } = await import("../src/server/base/index.ts");
const { explorerUrl } = await import("../src/server/explorador.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
globalThis.__rumboMailer = { kind: "none", send: async () => ({ id: null, outcome: "not_configured" }) };

const red = getRpc();
const segundos = () => `${String(Math.round((Date.now() - T0) / 1000)).padStart(3)} s`;
const direccion = (address) => new Address(address).toScVal();

/**
 * Las dos simulaciones tienen que dar bien. El nodo público son varios, y el que contesta puede venir unos ledgers atrás de lo que entró
 * recién: si dice que no, se le vuelve a preguntar.
 */
async function simular(tx, fn) {
  for (let intento = 1; ; intento++) {
    const sim = await red.simulateTransaction(tx);
    if (StellarRpc.Api.isSimulationSuccess(sim)) return sim;
    if (intento === 10) throw new Error(`the network did not simulate ${fn}: ${sim.error ?? "unknown"}`);
    await new Promise((listo) => setTimeout(listo, 2000));
  }
}

/** La transacción de una mesa, lista para mandar: la fuente es su propia cuenta y la autorización la firma la puerta. */
async function preparar(mesa, contrato, fn, args) {
  const tx = new TransactionBuilder(await red.getAccount(mesa.publicKey()), { fee: "1000000", networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(contrato).call(fn, ...args))
    .setTimeout(60)
    .build();
  const sim = await simular(tx, fn);
  const auth = await Promise.all(sim.result.auth.map((entry) => authorizeEntry(entry, puerta, sim.latestLedger + 100, NETWORK_PASSPHRASE)));
  const lista = StellarRpc.assembleTransaction(tx, sim).clearOperations().addOperation(Operation.invokeHostFunction({ func: tx.operations[0].func, auth })).build();
  lista.sign(mesa);
  return lista;
}

/** Las dos mesas a la vez. Tiene que entrar una sola, y la otra tiene que caerse por ese motivo y no por otro. */
async function carrera(texto, contrato, fn, args, motivo) {
  const mesas = [["Table one", mesaUno], ["Table two", mesaDos]];
  const listas = await Promise.all(mesas.map(([, llave]) => preparar(llave, contrato, fn, args)));
  console.log(`\n  [${segundos()}] ${texto}. The network simulated both, and both were valid. Sending them at once...`);
  const finales = await Promise.allSettled(listas.map((tx) => sendAndWait(red, tx)));
  let aceptadas = 0;
  const cierres = [];
  for (const [i, final] of finales.entries()) {
    const hash = Buffer.from(listas[i].hash()).toString("hex");
    const { ledger } = await red.pollTransaction(hash, { attempts: 20 });
    cierres.push(ledger);
    if (final.status === "fulfilled") aceptadas++;
    else if (!(final.reason instanceof ContractError) || final.reason.errorName !== motivo) throw final.reason;
    console.log(`          ${mesas[i][0]}: ${final.status === "fulfilled" ? "ACCEPTED" : `REFUSED, ${motivo} (#${final.reason.code})`}, in ledger ${ledger}`);
    console.log(`          ${explorerUrl("testnet", "tx", hash)}`);
  }
  if (aceptadas !== 1) throw new Error(`${aceptadas} were accepted, and it had to be exactly one`);
  console.log(`          ${cierres[0] === cierres[1] ? "Same ledger: they were decided together." : "The network put them in different ledgers this time. The contract refused the repeat all the same."}`);
}

async function main() {
  console.log("Two tables, the same person, the same instant, on the Stellar testnet. Everything is new: the accounts and the contract.");
  await Promise.all([puerta, mesaUno, mesaDos, ana].map((k) => fundWithFriendbot(k.publicKey())));
  console.log(`\n  [${segundos()}] Four new accounts, funded by friendbot: the door, two tables and Ana`);

  const repo = getRepo();
  const { id: eventId } = await repo.createEvent({ slug: "dos-mesas", name: "Two tables", startsAt: new Date().toISOString(), place: "Santa Cruz de la Sierra", organizerName: "The community", capacity: 10 });
  const event = await repo.updateEvent(eventId, { published: true });
  const ticket = await repo.createTicketType({ eventId, name: "Registration", priceUsdc: 0 });
  const almuerzo = await repo.createBenefit({ eventId, name: "Lunch", kind: "lunch", station: "Lunch table", sortOrder: 0 });
  await repo.linkBenefit(ticket.id, almuerzo.id, 0);
  const person = await repo.upsertPerson({ name: "Ana", email: "ana@example.com" });
  await repo.saveDevAccount({ personId: person.id, publicKey: ana.publicKey(), secretKey: ana.secret(), funded: true });
  const alta = await registerForEvent({ slug: event.slug, ticketTypeId: ticket.id, name: "Ana", email: "ana@example.com", lang: "en" });
  if (alta.kind !== "created") throw new Error(`the registration did not go through: ${[alta.reason ?? alta.kind, alta.detail].filter(Boolean).join(", ")}`);
  const contrato = (await repo.getTicketType(ticket.id)).contractId;
  console.log(`  [${segundos()}] Ana registers, in a new contract with the code that GitHub signed\n          ${explorerUrl("testnet", "contract", contrato)}`);

  await carrera("Two doors read Ana's pass", contrato, "check_in", [direccion(ana.publicKey()), direccion(cuenta)], "AlreadyCheckedIn");
  await carrera("Two tables give Ana her lunch", contrato, "redeem", [direccion(ana.publicKey()), nativeToScVal(0, { type: "u32" })], "AlreadyRedeemed");
}

let failed = null;
try {
  await main();
  console.log(`\nALL AS EXPECTED: each time the contract accepted one and refused the other, in ${segundos().trim()}.`);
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
