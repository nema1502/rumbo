// Lo que usan pnpm presence, pnpm door, pnpm badge y contracts/deploy/upload-presence.mjs para hablar con la red de prueba: cuentas nuevas,
// contratos a partir de sus WASM guardados, USDC de Circle y transacciones, también las que el contrato va a rechazar.
// Los nombres de funciones, argumentos y errores salen de cada WASM. Solo red de prueba, y sin leer ningún .env.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Account, Address, Asset, Horizon, Networks, Operation, SorobanDataBuilder, TransactionBuilder, contract, rpc, scValToNative } from "@stellar/stellar-sdk";
import { isBusyAnswer } from "../../src/lib/nodo-ocupado.ts";
import { gateCertificateMessage, hereMessage, readingMessage } from "../../src/lib/presencia-mensajes.ts";

export const PASSPHRASE = Networks.TESTNET;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
/** El USDC que emite Circle en la red de prueba. */
export const CIRCLE_USDC = {
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
};
/** Un USDC, en la unidad que usa el contrato: siete decimales. */
export const UNIT = 10_000_000n;
/** Lo más que se paga por entrar a un ledger, en stroops. Los recursos van aparte. */
const INCLUSION_FEE = "1000000";
/** Cuánto vale una transacción desde que se arma, en segundos. */
const TX_LIFE = 45;
const REQUEST_TIMEOUT_MS = 20_000;

export const server = new rpc.Server(RPC_URL);
const horizon = new Horizon.Server(HORIZON_URL);

export const explorer = (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** "12.5" para 125000000. */
export const usdc = (value) => String(Number(value) / Number(UNIT));

// ---------- La conexión ----------

/** Un servicio de la red de prueba no contestó, ni después de insistir. */
export class NetworkDown extends Error {}

const realFetch = globalThis.fetch;
let down = null;
/** La falla de conexión con que se cortó todo, si la hubo. El SDK la envuelve en errores que no la nombran. */
export const connectionProblem = () => down;

/** Lleno, el nodo contesta 200 y lo dice adentro: que se vuelva a mandar. */
const saysBusy = async (response) => isBusyAnswer(await response.clone().json().catch(() => null));

/** Cada pedido espera hasta 20 segundos y se repite tres veces. Repetir un envío no manda dos: el hash es el mismo. */
globalThis.fetch = async (input, init = {}) => {
  const { host } = new URL(input instanceof Request ? input.url : input);
  let problem;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(1500 * 2 ** (attempt - 1));
    try {
      const signals = [AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(init.signal ? [init.signal] : [])];
      const response = await realFetch(input, { ...init, signal: AbortSignal.any(signals) });
      if (response.status === 429 || response.status >= 500) problem = `it answered ${response.status}`;
      else if (await saysBusy(response)) problem = "it was full";
      else return response;
    } catch (error) {
      problem = error?.cause?.code ?? error?.name ?? String(error);
    }
  }
  down ??= new NetworkDown(`${host} did not answer after four attempts (${problem}).`);
  throw down;
};

/** Corre algo con la red cortada: si intenta conectarse, falla. */
export function offline(work) {
  const online = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("this step has to work without a connection");
  };
  try {
    return work();
  } finally {
    globalThis.fetch = online;
  }
}

let clockOffset = 0;
/** Ajusta el reloj con el del último ledger: la computadora de quien prueba puede estar corrida. */
export async function syncClock() {
  const { closeTime } = await server.getLatestLedger();
  clockOffset = Number(closeTime) - Math.floor(Date.now() / 1000);
  return Number(closeTime);
}
/** La hora de la red, en segundos. */
export const networkNow = () => Math.floor(Date.now() / 1000) + clockOffset;

// ---------- Los contratos, desde sus WASM ----------

/** `name`: "gate", "pool", "badge" o "pass". */
export function loadContract(name) {
  const wasm = readFileSync(new URL(`../../../contracts/wasm/rumbo_${name}.wasm`, import.meta.url));
  return { name, wasm, hash: createHash("sha256").update(wasm).digest("hex"), spec: contract.Spec.fromWasm(wasm) };
}

/** Una llamada: `code` dice qué contrato es, `id` cuál. */
export const call = (code, id, method, args = {}) => Operation.invokeContractFunction({ contract: id, function: method, args: code.spec.funcArgsToScVals(method, args) });

/** Lo que devolvió una función, sin el envoltorio de "bien o mal": lo malo ya falló antes. */
function decode(code, method, value) {
  const result = code.spec.funcResToNative(method, value);
  return typeof result?.unwrap === "function" ? result.unwrap() : result;
}

/** "UnknownKey (102)" para un error del contrato; "false signature (Crypto, InvalidInput)" para uno de la propia red. */
function errorName(code, type, value) {
  if (type === "Contract") {
    const found = code?.spec.errorCases().find((entry) => entry.value === Number(value));
    return `${found?.name ?? "contract error"} (${value})`;
  }
  const name = `${type}, ${value}`;
  return name === "Crypto, InvalidInput" ? `false signature (${name})` : name;
}

/** "invalid_input" es como escribe el SDK lo que la red llama "InvalidInput". */
const pascal = (text) => String(text).replace(/(?:^|_)(\w)/g, (_, letter) => letter.toUpperCase());

// ---------- Transacciones ----------

const draft = (account, operations, data) => {
  const builder = new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: PASSPHRASE, timebounds: { minTime: 0, maxTime: networkNow() + TX_LIFE } });
  for (const operation of operations) builder.addOperation(operation);
  if (data) builder.setSorobanData(data);
  return builder.build();
};

/** El último ledger donde este guion vio entrar algo suyo. */
let seen = 0;

/**
 * Firma, manda y espera. `prepare` arma la transacción con la cuenta recién leída. Si la red no la toma o se vence sin
 * entrar, arma otra: una vencida ya no puede entrar, así que nunca van dos.
 */
async function submit(signer, prepare) {
  let problem = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(2000);
    const tx = await prepare(await server.getAccount(signer.publicKey()));
    tx.sign(signer);
    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      problem = sent.errorResult?.result?.type ?? sent.status;
      continue;
    }
    while (networkNow() <= Number(tx.timeBounds.maxTime) + 10) {
      const found = await server.getTransaction(sent.hash);
      if (found.status !== "NOT_FOUND") {
        seen = Math.max(seen, found.ledger);
        return { hash: sent.hash, tx: found, feeStroops: Number(found.resultXdr.feeCharged) };
      }
      await sleep(1000);
    }
    problem = "it expired before a ledger took it";
  }
  throw new Error(`the network did not take the transaction: ${problem}`);
}

function mustSucceed(done, code) {
  if (done.tx.status !== "SUCCESS") throw new Error(`the network refused it: ${refusal(done.tx, code) ?? JSON.stringify(done.tx.resultXdr.result)} (${done.hash})`);
  return done;
}

export const sendClassic = async (signer, ...operations) => mustSucceed(await submit(signer, (account) => draft(account, operations)));

/**
 * Simula. El nodo público son varios, y el que contesta puede venir unos ledgers atrás de lo que entró recién: se le vuelve a preguntar
 * hasta que se ponga al día, diga que sí o que no. A un "no" de uno que está al día también se le pregunta tres veces.
 */
async function simulate(tx, code) {
  let answer;
  for (let attempt = 1, refusals = 0; attempt <= 10; attempt++) {
    if (attempt > 1) await sleep(2000);
    answer = await server.simulateTransaction(tx);
    if (answer.latestLedger < seen) continue;
    if (!answer.error) return answer;
    if (++refusals === 3) break;
  }
  if (!answer.error) return answer;
  throw new Error(`the simulation refused it: ${simulatedRefusal(answer.error, code)}`);
}

/**
 * Declara algo más de lo que gastó la simulación, y devuelve las instrucciones. Cuando varias personas se inscriben a la
 * vez, la lista que cada una simuló ya creció al llegar su turno, y con lo justo la red corta (Budget, ExceededLimit).
 */
function leaveRoom(builder) {
  const { resources, resourceFee } = builder.build();
  const instructions = Math.ceil(Number(resources.instructions) * 1.25);
  builder.setResources(instructions, Number(resources.diskReadBytes), Number(resources.writeBytes) + 1024).setResourceFee((resourceFee * 5n) / 4n + 50_000n);
  return instructions;
}

/** Una operación de contrato. `data`, la huella, solo si la operación no la dice sola. */
export async function sendOperation(signer, operation, { code, data } = {}) {
  let instructions = 0;
  const done = await submit(signer, async (account) => {
    const tx = draft(account, [operation], data);
    const simulation = await simulate(tx, code);
    instructions = leaveRoom(simulation.transactionData);
    return rpc.assembleTransaction(tx, simulation).build();
  });
  return { ...mustSucceed(done, code), instructions };
}

/** Llama a una función. Devuelve el hash y lo que contestó el contrato. */
export async function invoke(signer, code, id, method, args) {
  const done = await sendOperation(signer, call(code, id, method, args), { code });
  return { ...done, value: decode(code, method, done.tx.returnValue) };
}

/** Si la red todavía no tiene ese WASM. */
export const isMissing = (code) => server.getContractWasmByHash(code.hash, "hex").then(() => false, () => true);
export const upload = (signer, code) => sendOperation(signer, Operation.uploadContractWasm({ wasm: code.wasm }));

export async function deploy(signer, code, args) {
  const operation = Operation.createCustomContract({
    address: new Address(signer.publicKey()),
    wasmHash: Buffer.from(code.hash, "hex"),
    constructorArgs: code.spec.funcArgsToScVals("__constructor", args),
  });
  const done = await sendOperation(signer, operation, { code });
  return { ...done, id: scValToNative(done.tx.returnValue) };
}

/** La puerta de un evento, desplegada por el contrato de los pozos: solo así un pozo la acepta. Firma el servidor. */
export async function createGate(signer, code, pool, args) {
  const done = await invoke(signer, code, pool, "create_gate", { salt: randomBytes(32), ...args });
  return { ...done, id: done.value };
}

// Para preguntar no hace falta una cuenta que exista.
const reader = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
export const ask = async (operation, code) => simulate(draft(reader, [operation]), code);
export const read = async (code, id, method, args) => decode(code, method, (await ask(call(code, id, method, args), code)).result.retval);

/** Los saldos de un activo, leídos de su contrato. */
export const balanceOf = async (token, who) =>
  scValToNative((await ask(Operation.invokeContractFunction({ contract: token, function: "balance", args: [new Address(who).toScVal()] }))).result.retval);

// ---------- Lo que el contrato rechaza ----------

/** El motivo que anotó la red en los eventos de diagnóstico de esa transacción. Null si el nodo no los da. */
export function refusal(tx, code) {
  for (const { event } of tx.diagnosticEventsXdr ?? []) {
    const { topics } = event.body.value;
    if (topics[1]?.type !== "scvError" || scValToNative(topics[0]) !== "error") continue;
    const [[type, value]] = Object.entries(topics[1].value.toJSON());
    return errorName(code, pascal(type), pascal(value));
  }
  return null;
}

/** El mismo motivo, desde el texto de una simulación: "HostError: Error(Contract, #102)...". */
export function simulatedRefusal(text, code) {
  const [, type, value] = String(text).match(/Error\((\w+), #?(\w+)\)/) ?? [];
  return type ? errorName(code, type, value) : String(text).split("\n")[0];
}

/** Lo que tocan y lo que gastan varias llamadas juntas. Una entrada no se puede nombrar dos veces, y si alguna la escribe, va como escrita. */
function together(all) {
  const byKey = (side) => new Map(all.flatMap(({ resources }) => resources.footprint[side].map((key) => [key.toXdr("base64"), key])));
  const [readOnly, readWrite] = [byKey("readOnly"), byKey("readWrite")];
  for (const key of readWrite.keys()) readOnly.delete(key);
  const sum = (field) => all.reduce((total, { resources }) => total + Number(resources[field]), 0);
  return new SorobanDataBuilder()
    .setFootprint([...readOnly.values()], [...readWrite.values()])
    .setResources(sum("instructions"), sum("diskReadBytes"), sum("writeBytes"))
    .setResourceFee(all.reduce((total, { resourceFee }) => total + BigInt(resourceFee), 0n))
    .build();
}

/**
 * Manda algo que el contrato va a rechazar, para que quede en la red con su hash. La simulación no arma la huella de lo
 * que falla: se usa la de `twin`, una llamada que pasa y toca lo mismo, o varias que juntas tocan lo mismo.
 */
export async function sendRefused(signer, operation, { code, twin }) {
  const data = together((await Promise.all([twin].flat().map((one) => ask(one, code)))).map(({ transactionData }) => transactionData.build()));
  const enough = new SorobanDataBuilder(data).setResourceFee((data.resourceFee * 13n) / 10n).build();
  const done = await submit(signer, async (account) => draft(account, [operation], enough));
  if (done.tx.status === "SUCCESS") throw new Error(`the contract accepted something it had to refuse (${done.hash})`);
  const reason = refusal(done.tx, code);
  if (reason) return { ...done, reason, source: "network" };
  const { error } = await server.simulateTransaction(draft(reader, [operation]));
  return { ...done, reason: simulatedRefusal(error, code), source: "simulation" };
}

// ---------- Cuentas y USDC ----------

export async function fund(address) {
  const exists = () => server.getAccount(address).then(() => true, () => false);
  if (await exists()) return;
  let problem;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(3000 * attempt);
    const response = await fetch(`${FRIENDBOT_URL}?addr=${address}`);
    // Una respuesta perdida también sirve si la cuenta ya existe.
    if (response.ok || (await exists())) return;
    problem = response.status;
  }
  throw new Error(`friendbot did not fund ${address}: it answered ${problem}`);
}

/** Cambia XLM por exactamente `amount` USDC de Circle, en la propia red. Tira si nadie los vende. */
export async function buyCircleUsdc(buyer, amount) {
  const asset = new Asset("USDC", CIRCLE_USDC.issuer);
  const { records } = await horizon.strictReceivePaths([Asset.native()], asset, String(amount)).call();
  const [best] = records.sort((a, b) => Number(a.source_amount) - Number(b.source_amount));
  if (!best) throw new Error("nobody is selling Circle's USDC for XLM");
  const swap = Operation.pathPaymentStrictReceive({
    sendAsset: Asset.native(),
    // Hasta un 5 por ciento más de lo cotizado.
    sendMax: (Number(best.source_amount) * 1.05).toFixed(7),
    destination: buyer.publicKey(),
    destAsset: asset,
    destAmount: String(amount),
    path: best.path.map((step) => (step.asset_type === "native" ? Asset.native() : new Asset(step.asset_code, step.asset_issuer))),
  });
  return { ...(await sendClassic(buyer, Operation.changeTrust({ asset }), swap)), asset, xlm: Number(best.source_amount) };
}

/** Un USDC propio, de prueba, para cuando el de Circle no se consigue. Lo emite `issuer`, y `buyer` recibe `amount`. */
export async function issueTestUsdc(issuer, buyer, amount) {
  const asset = new Asset("USDC", issuer.publicKey());
  await sendClassic(buyer, Operation.changeTrust({ asset }));
  const done = await sendClassic(issuer, Operation.payment({ destination: buyer.publicKey(), asset, amount: String(amount) }));
  await sendOperation(issuer, Operation.createStellarAssetContract({ asset }));
  return { ...done, asset };
}

export const acceptAsset = (holder, asset) => sendClassic(holder, Operation.changeTrust({ asset }));

// ---------- Las firmas ----------

const sign = (keypair, message) => keypair.sign(Buffer.from(message));

/**
 * Una lectura con sus tres firmas: la del evento (este celular es de esta cuenta), la del celular de quien asiste (estoy
 * en este puesto) y la del celular que lee. No usa la red. `at`, en segundos.
 */
export function signReading({ gate, pass, station, eventKey, attendee, phone, scanner, at }) {
  const scope = { networkPassphrase: PASSPHRASE, gate };
  const account = attendee.publicKey();
  const phoneKey = phone.rawPublicKey();
  const window = Math.floor(at / 20);
  return {
    pass,
    attendee: account,
    phone: phoneKey,
    cert_sig: sign(eventKey, gateCertificateMessage(scope, account, pass, phoneKey)),
    window,
    phone_sig: sign(phone, hereMessage(scope, account, station, window)),
    station,
    scanner: scanner.rawPublicKey(),
    at: BigInt(at),
    scanner_sig: sign(scanner, readingMessage(scope, { station, account, pass, phone: phoneKey, window, at })),
  };
}
