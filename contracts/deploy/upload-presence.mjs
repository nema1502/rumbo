// Sube a la red de prueba el código de rumbo-gate y rumbo-pool, crea el pozo con el USDC de Circle y lo comprueba con
// un recorrido corto: una puerta, tres personas leídas en el puesto de quien financia, el cobro y la devolución.
//
// Uso, desde la raíz del repositorio (no hace falta Rust: usa los WASM de contracts/wasm/):
//   (cd app && pnpm install)
//   node contracts/deploy/upload-presence.mjs            corre todo y no toca ningún archivo del repositorio
//   node contracts/deploy/upload-presence.mjs --save     además, anota lo público en presence.testnet.json
//   node contracts/deploy/upload-presence.mjs --test-usdc   sin cambiar XLM: emite un USDC propio, de prueba
//
// Las cuentas son nuevas y las fondea friendbot. Sus llaves quedan fuera del repositorio, en la carpeta personal
// (~/.rumbo/), para poder seguir usando el mismo pozo. Nunca se imprimen.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import * as net from "../../app/scripts/lib/presence-network.mjs";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const { Keypair, Operation, SorobanDataBuilder, xdr } = require("@stellar/stellar-sdk");
const { UNIT, explorer, networkNow } = net;

const HOUR = 3600;
/** Unos 180 días en ledgers de 5 segundos: lo más que la red deja guardar algo sin renovarlo. */
const CODE_LIFE = 3_110_399;
/** La regla del recorrido: 5 por persona, hasta 10, con 10 de anticipo. Van tres: cobra 15 y vuelven 35. */
const RULE = { perPerson: 5n * UNIT, maxPeople: 10, advance: 10n * UNIT, visits: 3 };

const save = process.argv.includes("--save");
const transactions = [];

/** Muestra una transacción aceptada y la anota, con lo que gastó. Las instrucciones son las declaradas: se cobran. */
async function note(what, sending) {
  const done = await sending.catch((error) => {
    throw new Error(`${what}: ${error.message}`, { cause: error });
  });
  transactions.push({ what, hash: done.hash, feeStroops: done.feeStroops, ...(done.instructions > 0 && { declaredInstructions: done.instructions }) });
  console.log(`  ${what}\n    ${explorer("tx", done.hash)}`);
  return done;
}

/** Las llaves de una corrida anterior, o unas nuevas. */
function loadKeys() {
  const file = join(homedir(), ".rumbo", "presence-testnet-keys.json");
  const names = ["operator", "organizer", "sponsor", "eventKey", "scanner"];
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const keys = Object.fromEntries(names.map((name) => [name, saved[name] ? Keypair.fromSecret(saved[name]) : Keypair.random()]));
  mkdirSync(join(homedir(), ".rumbo"), { recursive: true });
  writeFileSync(file, JSON.stringify(Object.fromEntries(names.map((name) => [name, keys[name].secret()]))), { mode: 0o600 });
  return keys;
}

async function upload(code) {
  const missing = await net.isMissing(code);
  if (missing) await note(`upload rumbo_${code.name}.wasm`, net.upload(keys.operator, code));
  else console.log(`  rumbo_${code.name}.wasm was already on the network`);
}

/**
 * El código también paga alquiler, y es lo caro. Los contratos lo renuevan solos cuando le quedan menos de 30 días, y
 * entonces lo paga quien justo los estaba usando. Pagarlo acá deja ese costo del lado de quien despliega.
 */
async function keepCodeAlive({ name, hash }) {
  const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash, "hex") }));
  const [entry] = (await net.server.getLedgerEntries(key)).entries;
  const { sequence } = await net.server.getLatestLedger();
  // Más de cinco meses por delante: no hace falta.
  if (entry?.liveUntilLedgerSeq - sequence > (CODE_LIFE * 5) / 6) return;
  const data = new SorobanDataBuilder().setReadOnly([key]).build();
  await note(`keep rumbo_${name}.wasm alive for 180 days`, net.sendOperation(keys.operator, Operation.extendFootprintTtl({ extendTo: CODE_LIFE }), { data }));
}

/** El USDC del recorrido: el de Circle y, si no se consigue, uno propio de prueba, para que nadie se quede trabado. */
async function getUsdc(amount) {
  const text = String(amount / UNIT);
  let asset;
  try {
    if (process.argv.includes("--test-usdc")) throw new Error("asked with --test-usdc");
    ({ asset } = await note(`the sponsor swaps XLM for ${text} USDC`, net.buyCircleUsdc(keys.sponsor, text)));
  } catch (error) {
    if (net.connectionProblem()) throw error;
    console.log(`  Not using Circle's USDC (${error.message}): issuing a test USDC here instead.`);
    const issuer = Keypair.random();
    await net.fund(issuer.publicKey());
    ({ asset } = await note("the test USDC is issued", net.issueTestUsdc(issuer, keys.sponsor, text)));
  }
  await note("the organizer accepts it", net.acceptAsset(keys.organizer, asset));
  return asset;
}

const invoke = async (what, signer, code, id, method, args) => (await note(what, net.invoke(signer, code, id, method, args))).value;
const deploy = async (what, signer, code, args) => (await note(what, net.deploy(signer, code, args))).id;

const keys = loadKeys();
const address = Object.fromEntries(["operator", "organizer", "sponsor"].map((name) => [name, keys[name].publicKey()]));
const people = Array.from({ length: RULE.visits }, () => Keypair.random());

console.log("Accounts, funded by friendbot");
await net.syncClock();
await Promise.all([keys.operator, keys.organizer, keys.sponsor, ...people].map((one) => net.fund(one.publicKey())));

console.log("\nContract code");
const code = { gate: net.loadContract("gate"), pool: net.loadContract("pool"), pass: net.loadContract("pass") };
for (const one of Object.values(code)) await upload(one);
await keepCodeAlive(code.gate);
await keepCodeAlive(code.pool);

console.log("\nUSDC and the pool contract");
const total = RULE.perPerson * BigInt(RULE.maxPeople);
const asset = await getUsdc(total);
const token = asset.contractId(net.PASSPHRASE);
const pool = await deploy("create the pool contract", keys.operator, code.pool, {
  asset: token,
  gate_wasm: Buffer.from(code.gate.hash, "hex"),
  operator: address.operator,
});

console.log("\nA sample event: its gate and its pass");
const closesAt = networkNow() + 24 * HOUR;
const { id: gate } = await note("the pool contract creates the gate", net.createGate(keys.operator, code.pool, pool, {
  organizer: address.organizer,
  issuer: keys.eventKey.rawPublicKey(),
  closes_at: BigInt(closesAt),
  grace: BigInt(HOUR),
}));
const pass = await deploy("create the pass", keys.operator, code.pass, {
  organizer: address.organizer,
  treasury: address.operator,
  gate,
  asset: token,
  price: 0n,
  fee_bps: 0,
  capacity: 1000,
  benefits: 0,
});
await invoke("the operator adds the pass to the gate", keys.operator, code.gate, gate, "add_pass", { pass });
for (const [index, person] of people.entries()) await invoke(`attendee ${index + 1} registers`, person, code.pass, pass, "register", { attendee: person.publicKey() });

console.log("\nThe sponsor opens a station, authorizes a phone and deposits");
const station = await invoke("the sponsor opens a station", keys.sponsor, code.gate, gate, "open_station", { admin: address.sponsor });
await invoke("the sponsor authorizes a scanner", keys.sponsor, code.gate, gate, "set_key", {
  station,
  key: keys.scanner.rawPublicKey(),
  from: BigInt(networkNow() - 600),
  until: BigInt(closesAt),
});
const balance = (who) => net.balanceOf(token, who);
const before = { organizer: await balance(address.organizer), sponsor: await balance(address.sponsor) };
const id = await invoke("the sponsor deposits 50 USDC, 10 of them in advance", keys.sponsor, code.pool, pool, "open", {
  sponsor: address.sponsor,
  gate,
  station,
  per_person: RULE.perPerson,
  max_people: RULE.maxPeople,
  advance: RULE.advance,
});

console.log("\nThree people read in one transaction, the payment and the refund");
const reads = people.map((attendee) =>
  net.signReading({ gate, pass, station, eventKey: keys.eventKey, attendee, phone: Keypair.random(), scanner: keys.scanner, at: networkNow() - 5 }),
);
const codes = await invoke("three readings signed by both phones", keys.operator, code.gate, gate, "record_many", { reads });
assert.deepEqual([...codes], [0, 0, 0]);
assert.equal(await invoke("the pool pays for the people counted", keys.operator, code.pool, pool, "settle", { id }), 5n * UNIT);
assert.equal(await invoke("the organizer ends it early and the rest goes back", keys.organizer, code.pool, pool, "cancel", { id }), 35n * UNIT);

const state = await net.read(code.pool, pool, "pool", { id });
assert.equal(state.people, RULE.visits);
assert.equal((await balance(address.organizer)) - before.organizer, 15n * UNIT);
assert.equal(before.sponsor - (await balance(address.sponsor)), 15n * UNIT);
assert.equal(await balance(pool), 0n);

const amount = (value) => String(value);
const hex = (bytes) => Buffer.from(bytes).toString("hex");
if (save) writeFileSync(
  new URL("presence.testnet.json", import.meta.url),
  `${JSON.stringify(
    {
      network: "testnet",
      networkPassphrase: net.PASSPHRASE,
      rpcUrl: net.RPC_URL,
      horizonUrl: net.HORIZON_URL,
      friendbotUrl: net.FRIENDBOT_URL,
      deployedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      wasm: Object.fromEntries(Object.values(code).map(({ name, hash, wasm }) => [name, { hash, bytes: wasm.length }])),
      asset: { code: "USDC", issuer: asset.getIssuer(), contract: token, decimals: 7, circle: token === net.CIRCLE_USDC.contract },
      pool: { contract: pool, operator: address.operator, explorer: explorer("contract", pool) },
      sample: {
        gate: { contract: gate, closesAt, explorer: explorer("contract", gate) },
        pass: { contract: pass, explorer: explorer("contract", pass) },
        accounts: { organizer: address.organizer, sponsor: address.sponsor },
        eventKey: hex(keys.eventKey.rawPublicKey()),
        scannerKey: hex(keys.scanner.rawPublicKey()),
        station,
        poolId: id,
        deposited: amount(total),
        released: amount(state.released),
        refunded: amount(state.refunded),
        people: state.people,
      },
      transactions,
    },
    null,
    2,
  )}\n`,
);
console.log(`\n50 USDC went in, the organizer got 15, 35 went back to the sponsor and the pool holds 0.\n${explorer("contract", pool)}`);
