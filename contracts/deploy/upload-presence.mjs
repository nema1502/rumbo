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
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateCertificateMessage, hereMessage, readingMessage } from "../../app/src/lib/presencia-mensajes.ts";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder, contract, rpc, xdr } = require("@stellar/stellar-sdk");

const NETWORK = Networks.TESTNET;
const RPC_URL = "https://soroban-testnet.stellar.org";
const HORIZON_URL = "https://horizon-testnet.stellar.org";
const FRIENDBOT_URL = "https://friendbot.stellar.org";
const CIRCLE_USDC = {
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
};
const UNIT = 10_000_000n;
const HOUR = 3600;
/** Unos 180 días en ledgers de 5 segundos: lo más que la red deja guardar algo sin renovarlo. */
const CODE_LIFE = 3_110_399;
/** La regla del recorrido: 5 por persona, hasta 10, con 10 de anticipo. Van tres: cobra 15 y vuelven 35. */
const RULE = { perPerson: 5n * UNIT, maxPeople: 10, advance: 10n * UNIT, visits: 3 };

const server = new rpc.Server(RPC_URL);
const horizon = new Horizon.Server(HORIZON_URL);
const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const explorer = (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
const save = process.argv.includes("--save");
const transactions = [];

/** Anota una transacción aceptada, con lo que gastó. */
async function note(what, hash) {
  const tx = await server.pollTransaction(hash, { attempts: 30 });
  assert.equal(tx.status, "SUCCESS", `${what}: the network answered ${tx.status} (${hash})`);
  // Las instrucciones que la transacción declaró: la red cobra por ellas. Las clásicas no llevan.
  const declared = JSON.stringify(tx.envelopeXdr, (_, value) => (typeof value === "bigint" ? String(value) : value)).match(/"instructions":"?(\d+)/);
  transactions.push({ what, hash, feeStroops: Number(tx.resultXdr.feeCharged), ...(Number(declared?.[1]) > 0 && { declaredInstructions: Number(declared[1]) }) });
  console.log(`  ${what}\n    ${explorer("tx", hash)}`);
  return tx;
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

async function fund(keypair) {
  const address = keypair.publicKey();
  if (await horizon.loadAccount(address).then(() => true, () => false)) return;
  let problem = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    const response = await fetch(`${FRIENDBOT_URL}?addr=${address}`).catch((error) => ({ ok: false, status: error.message }));
    // Una respuesta perdida también sirve si la cuenta ya existe.
    if (response.ok || (await horizon.loadAccount(address).then(() => true, () => false))) return;
    problem = response.status;
  }
  throw new Error(`friendbot did not fund ${address}: ${problem}`);
}

async function classic(what, signer, ...operations) {
  const builder = new TransactionBuilder(await horizon.loadAccount(signer.publicKey()), { fee: String(Number(BASE_FEE) * 100), networkPassphrase: NETWORK });
  operations.forEach((operation) => builder.addOperation(operation));
  const tx = builder.setTimeout(60).build();
  tx.sign(signer);
  const { hash } = await horizon.submitTransaction(tx);
  await note(what, hash);
}

/** Una operación de contrato, simulada, firmada por `signer` y mandada. `footprint`, si la operación no lo dice sola. */
async function operation(what, signer, op, footprint) {
  const account = await server.getAccount(signer.publicKey());
  const draft = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK }).addOperation(op).setTimeout(60);
  if (footprint) draft.setSorobanData(footprint);
  const tx = await server.prepareTransaction(draft.build());
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error(`${what}: the network did not take it, ${sent.status} (${sent.hash})`);
  return note(what, sent.hash);
}

async function upload(name) {
  const wasm = readFileSync(here(`../wasm/rumbo_${name}.wasm`));
  const hash = createHash("sha256").update(wasm).digest("hex");
  const known = await server.getContractWasmByHash(hash, "hex").then(() => true, () => false);
  if (known) console.log(`  rumbo_${name}.wasm was already on the network`);
  else await operation(`upload rumbo_${name}.wasm`, keys.operator, Operation.uploadContractWasm({ wasm }));
  return { hash, bytes: wasm.length };
}

/**
 * El código también paga alquiler, y es lo caro. Los contratos lo renuevan solos cuando le quedan menos de 30 días, y
 * entonces lo paga quien justo los estaba usando. Pagarlo acá deja ese costo del lado de quien despliega.
 */
async function keepCodeAlive(name, hash) {
  const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash, "hex") }));
  const [entry] = (await server.getLedgerEntries(key)).entries;
  const { sequence } = await server.getLatestLedger();
  // Más de cinco meses por delante: no hace falta.
  if (entry?.liveUntilLedgerSeq - sequence > (CODE_LIFE * 5) / 6) return;
  await operation(`keep rumbo_${name}.wasm alive for 180 days`, keys.operator, Operation.extendFootprintTtl({ extendTo: CODE_LIFE }), new SorobanDataBuilder().setReadOnly([key]).build());
}

const options = (signer, contractId) => ({
  contractId,
  rpcUrl: RPC_URL,
  networkPassphrase: NETWORK,
  publicKey: signer.publicKey(),
  ...contract.basicNodeSigner(signer, NETWORK),
});

async function deploy(what, signer, wasmHash, args) {
  const sent = await (await contract.Client.deploy(args, { ...options(signer), wasmHash, format: "hex" })).signAndSend();
  await note(what, sent.sendTransactionResponse.hash);
  return sent.result.options.contractId;
}

const read = async (contractId, method, args = {}) => {
  const value = (await (await contract.Client.from(options(keys.operator, contractId)))[method](args)).result;
  return value?.unwrap ? value.unwrap() : value;
};
async function invoke(what, signer, contractId, method, args) {
  const client = await contract.Client.from(options(signer, contractId));
  const sent = await (await client[method](args)).signAndSend();
  await note(what, sent.sendTransactionResponse.hash);
  return sent.result?.unwrap ? sent.result.unwrap() : sent.result;
}

/** Cambia XLM por USDC de Circle en la propia red. Devuelve el activo, o null si hoy no se puede. */
async function buyCircleUsdc(text) {
  const circle = new Asset("USDC", CIRCLE_USDC.issuer);
  assert.equal(circle.contractId(NETWORK), CIRCLE_USDC.contract);
  try {
    const { records } = await horizon.strictReceivePaths([Asset.native()], circle, text).call();
    const [best] = records.sort((a, b) => Number(a.source_amount) - Number(b.source_amount));
    if (!best) return null;
    await classic("the organizer accepts USDC", keys.organizer, Operation.changeTrust({ asset: circle }));
    await classic(
      `the sponsor swaps XLM for ${text} USDC`,
      keys.sponsor,
      Operation.changeTrust({ asset: circle }),
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        // Hasta un 5 por ciento más de lo cotizado.
        sendMax: (Number(best.source_amount) * 1.05).toFixed(7),
        destination: keys.sponsor.publicKey(),
        destAsset: circle,
        destAmount: text,
        path: best.path.map((step) => (step.asset_type === "native" ? Asset.native() : new Asset(step.asset_code, step.asset_issuer))),
      }),
    );
    return circle;
  } catch (error) {
    console.log(`  The swap failed: ${JSON.stringify(error.response?.data?.extras?.result_codes ?? error.message)}`);
    return null;
  }
}

/** El USDC del recorrido: el de Circle y, si no se consigue, uno propio de prueba, para que nadie se quede trabado. */
async function getUsdc(amount) {
  const text = String(amount / UNIT);
  const circle = process.argv.includes("--test-usdc") ? null : await buyCircleUsdc(text);
  if (circle) return { asset: circle, official: true };
  console.log("  Not using Circle's USDC: issuing a test USDC here instead.");
  const issuer = Keypair.random();
  await fund(issuer);
  const asset = new Asset("USDC", issuer.publicKey());
  await classic("the organizer accepts the test USDC", keys.organizer, Operation.changeTrust({ asset }));
  await classic("the sponsor accepts the test USDC", keys.sponsor, Operation.changeTrust({ asset }));
  await classic("the test USDC is issued", issuer, Operation.payment({ destination: keys.sponsor.publicKey(), asset, amount: text }));
  await operation("the test USDC gets its contract", issuer, Operation.createStellarAssetContract({ asset }));
  return { asset, official: false };
}

const seconds = () => Math.floor(Date.now() / 1000);
const sign = (keypair, message) => keypair.sign(Buffer.from(message));

/** Una lectura con sus tres firmas. Nada de esto necesita la red. */
function signReading({ gate, pass, station, attendee }) {
  const scope = { networkPassphrase: NETWORK, gate };
  const phone = Keypair.random();
  const account = attendee.publicKey();
  const at = seconds() - 5;
  const window = Math.floor(at / 20);
  const phoneKey = phone.rawPublicKey();
  return {
    pass,
    attendee: account,
    phone: phoneKey,
    cert_sig: sign(keys.eventKey, gateCertificateMessage(scope, account, pass, phoneKey)),
    window,
    phone_sig: sign(phone, hereMessage(scope, account, window)),
    station,
    scanner: keys.scanner.rawPublicKey(),
    at: BigInt(at),
    scanner_sig: sign(keys.scanner, readingMessage(scope, { station, account, phone: phoneKey, window, at })),
  };
}

const keys = loadKeys();
const address = Object.fromEntries(["operator", "organizer", "sponsor"].map((name) => [name, keys[name].publicKey()]));
const people = Array.from({ length: RULE.visits }, () => Keypair.random());

console.log("Accounts, funded by friendbot");
await Promise.all([keys.operator, keys.organizer, keys.sponsor, ...people].map(fund));

console.log("\nContract code");
const wasm = { gate: await upload("gate"), pool: await upload("pool"), pass: await upload("pass") };
await keepCodeAlive("gate", wasm.gate.hash);
await keepCodeAlive("pool", wasm.pool.hash);

console.log("\nUSDC and the pool contract");
const total = RULE.perPerson * BigInt(RULE.maxPeople);
const { asset, official } = await getUsdc(total);
const token = asset.contractId(NETWORK);
const pool = await deploy("create the pool contract", keys.operator, wasm.pool.hash, {
  asset: token,
  gate_wasm: Buffer.from(wasm.gate.hash, "hex"),
  operator: address.operator,
});

console.log("\nA sample event: its gate and its pass");
const closesAt = seconds() + 24 * HOUR;
const gate = await deploy("create the gate", keys.operator, wasm.gate.hash, {
  organizer: address.organizer,
  operator: address.operator,
  issuer: keys.eventKey.rawPublicKey(),
  closes_at: BigInt(closesAt),
  grace: BigInt(HOUR),
});
const pass = await deploy("create the pass", keys.operator, wasm.pass.hash, {
  organizer: address.organizer,
  treasury: address.operator,
  gate,
  asset: token,
  price: 0n,
  fee_bps: 0,
  capacity: 1000,
  benefits: 0,
});
await invoke("the operator adds the pass to the gate", keys.operator, gate, "add_pass", { pass });
for (const [index, person] of people.entries()) await invoke(`attendee ${index + 1} registers`, person, pass, "register", { attendee: person.publicKey() });

console.log("\nThe sponsor opens a station, authorizes a phone and deposits");
const station = await invoke("the sponsor opens a station", keys.sponsor, gate, "open_station", { admin: address.sponsor });
await invoke("the sponsor authorizes a scanner", keys.sponsor, gate, "set_key", {
  station,
  key: keys.scanner.rawPublicKey(),
  from: BigInt(seconds() - 600),
  until: BigInt(closesAt),
});
const balance = (who) => read(token, "balance", { id: who });
const before = { organizer: await balance(address.organizer), sponsor: await balance(address.sponsor) };
const id = await invoke("the sponsor deposits 50 USDC, 10 of them in advance", keys.sponsor, pool, "open", {
  sponsor: address.sponsor,
  gate,
  station,
  per_person: RULE.perPerson,
  max_people: RULE.maxPeople,
  advance: RULE.advance,
});

console.log("\nThree people read in one transaction, the payment and the refund");
const reads = people.map((attendee) => signReading({ gate, pass, station, attendee }));
const codes = await invoke("three readings signed by both phones", keys.operator, gate, "record_many", { reads });
assert.deepEqual([...codes], [0, 0, 0]);
assert.equal(await invoke("the pool pays for the people counted", keys.operator, pool, "settle", { id }), 5n * UNIT);
assert.equal(await invoke("the organizer ends it early and the rest goes back", keys.organizer, pool, "cancel", { id }), 35n * UNIT);

const state = await read(pool, "pool", { id });
assert.equal(state.people, RULE.visits);
assert.equal((await balance(address.organizer)) - before.organizer, 15n * UNIT);
assert.equal(before.sponsor - (await balance(address.sponsor)), 15n * UNIT);
assert.equal(await balance(pool), 0n);

const amount = (value) => String(value);
const hex = (bytes) => Buffer.from(bytes).toString("hex");
if (save) writeFileSync(
  here("presence.testnet.json"),
  `${JSON.stringify(
    {
      network: "testnet",
      networkPassphrase: NETWORK,
      rpcUrl: RPC_URL,
      horizonUrl: HORIZON_URL,
      friendbotUrl: FRIENDBOT_URL,
      deployedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      wasm,
      asset: { code: "USDC", issuer: asset.getIssuer(), contract: token, decimals: 7, circle: official },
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
