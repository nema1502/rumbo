// Sube a la red de prueba el código de rumbo-gate y rumbo-pool, crea el pozo con el USDC de Circle y lo comprueba con
// un recorrido corto: una puerta, tres personas leídas en el puesto de quien financia, el cobro y la devolución.
//
// Uso, desde la raíz del repositorio (no hace falta Rust: usa los WASM de contracts/wasm/):
//   (cd app && pnpm install)
//   node contracts/deploy/upload-presence.mjs
//
// Lo público queda en presence.testnet.json. Las llaves de las cuentas, que son nuevas y las fondea friendbot, quedan
// fuera del repositorio, en la carpeta personal (~/.rumbo/), para poder seguir usando el mismo pozo. Nunca se imprimen.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateCertificateMessage, hereMessage, readingMessage } from "../../app/src/lib/presencia-mensajes.ts";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, contract, rpc } = require("@stellar/stellar-sdk");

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
/** La regla del recorrido: 5 por persona, hasta 10, con 10 de anticipo. Van tres: cobra 15 y vuelven 35. */
const RULE = { perPerson: 5n * UNIT, maxPeople: 10, advance: 10n * UNIT, visits: 3 };

const server = new rpc.Server(RPC_URL);
const horizon = new Horizon.Server(HORIZON_URL);
const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const explorer = (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
const transactions = [];

/** Anota una transacción aceptada, con lo que gastó. */
async function note(what, hash) {
  const tx = await server.pollTransaction(hash, { attempts: 30 });
  assert.equal(tx.status, "SUCCESS", `${what}: la red contestó ${tx.status} (${hash})`);
  const envelope = tx.envelopeXdr.v1().tx();
  const soroban = envelope.ext().switch() === 1 ? envelope.ext().sorobanData().resources().instructions() : undefined;
  const entry = { what, hash, feeStroops: Number(tx.resultXdr.feeCharged().toString()), ...(soroban && { instructions: soroban }) };
  transactions.push(entry);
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
  const response = await fetch(`${FRIENDBOT_URL}?addr=${address}`);
  if (!response.ok) throw new Error(`friendbot no fondeó ${address}: ${response.status}`);
}

async function classic(what, signer, ...operations) {
  const builder = new TransactionBuilder(await horizon.loadAccount(signer.publicKey()), { fee: String(Number(BASE_FEE) * 100), networkPassphrase: NETWORK });
  operations.forEach((operation) => builder.addOperation(operation));
  const tx = builder.setTimeout(60).build();
  tx.sign(signer);
  const { hash } = await horizon.submitTransaction(tx);
  await note(what, hash);
}

/** Una operación de contrato, simulada, firmada por `signer` y mandada. */
async function operation(what, signer, op) {
  const account = await server.getAccount(signer.publicKey());
  const draft = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK }).addOperation(op).setTimeout(60).build();
  const tx = await server.prepareTransaction(draft);
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`${what}: la red no la aceptó (${sent.hash})`);
  return note(what, sent.hash);
}

async function upload(name) {
  const wasm = readFileSync(here(`../wasm/rumbo_${name}.wasm`));
  const hash = createHash("sha256").update(wasm).digest("hex");
  const known = await server.getContractWasmByHash(hash, "hex").then(() => true, () => false);
  if (known) console.log(`  rumbo_${name}.wasm ya estaba en la red`);
  else await operation(`upload rumbo_${name}.wasm`, keys.operator, Operation.uploadContractWasm({ wasm }));
  return { hash, bytes: wasm.length };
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

/** Consigue USDC de Circle cambiando XLM en la propia red. Si no hay con quién cambiar, emite uno de prueba. */
async function getUsdc(amount) {
  const circle = new Asset("USDC", CIRCLE_USDC.issuer);
  assert.equal(circle.contractId(NETWORK), CIRCLE_USDC.contract);
  const text = String(amount / UNIT);
  const path = await horizon.strictReceivePaths([Asset.native()], circle, text).call().catch(() => ({ records: [] }));
  if (path.records.length) {
    const [best] = path.records;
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
    return { asset: circle, official: true };
  }
  console.log("  No hay con quién cambiar XLM por el USDC de Circle: se usa uno de prueba, emitido acá.");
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

console.log("Las cuentas, con friendbot");
await Promise.all([keys.operator, keys.organizer, keys.sponsor, ...people].map(fund));

console.log("El código");
const wasm = { gate: await upload("gate"), pool: await upload("pool"), pass: await upload("pass") };

console.log("El USDC y el pozo");
const total = RULE.perPerson * BigInt(RULE.maxPeople);
const { asset, official } = await getUsdc(total);
const token = asset.contractId(NETWORK);
const pool = await deploy("create the pool contract", keys.operator, wasm.pool.hash, {
  asset: token,
  gate_wasm: Buffer.from(wasm.gate.hash, "hex"),
  operator: address.operator,
});

console.log("Un evento de muestra: la puerta y su pase");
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
for (const person of people) await invoke("someone registers", person, pass, "register", { attendee: person.publicKey() });

console.log("Quien financia abre su puesto, autoriza su celular y deposita");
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

console.log("Tres personas leídas, en una sola transacción; el cobro y la devolución");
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
writeFileSync(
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
        eventKey: keys.eventKey.rawPublicKey().toString("hex"),
        scannerKey: keys.scanner.rawPublicKey().toString("hex"),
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
console.log(`\nEntraron 50, quien organiza cobró 15, volvieron 35 y el pozo quedó en 0.\n${explorer("contract", pool)}`);
