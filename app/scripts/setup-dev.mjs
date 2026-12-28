// Prepara el entorno de desarrollo en la red de prueba de Stellar:
//   1. genera en .env.local las llaves que falten (servidor, puerta, quien organiza, Rumbo),
//   2. fondea cada cuenta con friendbot, y recarga a la que paga si le queda poco,
//   3. comprueba que el USDC de Circle de la red de prueba se puede comprar con el XLM de friendbot,
//   4. deja con línea de confianza a quien organiza y a Rumbo, para que puedan recibir el pago,
//   5. y, si las llaves no son las del despliegue de muestra, arma un despliegue propio (abajo).
// Se puede correr las veces que haga falta: solo hace lo que falta. Nunca toca otra red que la de prueba.
//
// El despliegue de muestra (contracts/rumbo-pass/deploy/testnet.json) sirve solo con las llaves de quien lo desplegó:
// sus contratos aceptan esa puerta. Con esas llaves en .env.local, este script usa sus cuentas, como siempre. Con otras
// (un clon nuevo), la entrada se rechazaría y el canje no tendría quien lo firme, así que arma un despliegue propio:
// escribe data/despliegue-local.json con la misma forma (el mismo código de contrato, que ya está subido a la red de
// prueba, el mismo USDC de Circle y las cuentas de esta máquina),
// despliega un contrato gratis y uno pago con el mismo desplegador que usa la app al publicar un evento, y deja
// RUMBO_DEPLOY_JSON apuntando ahí. Todo queda en data/, que git ignora.
//
// Si el USDC de Circle no se consigue (nadie lo vende, el precio está fuera de lugar), el clon emite uno propio, lo dice
// en una línea y todo lo demás sigue igual: ahí aparece STELLAR_ISSUER_SECRET. La próxima corrida vuelve a probar.
//
// Con despliegue propio, .env.local se escribe una sola vez y al final. Si la red de prueba o friendbot no contestan,
// queda como estaba y alcanza con correr de nuevo.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { KEY_NAMES, deployMode, saysNotOurContract, usdcOfClone } from "./lib/despliegue.mjs";
import { APP_DIR, ENV_PATH, loadEnv, readEnvFile, upsertEnv } from "./lib/env.mjs";

process.chdir(APP_DIR);
/** Lo llama pnpm demo: no repite al final el resumen ni qué correr después, que lo dice la demo. */
const fromDemo = process.argv.includes("--from-demo");
const envExisted = existsSync(ENV_PATH);
loadEnv();

if ((process.env.STELLAR_NETWORK || "testnet") !== "testnet") {
  console.error(`This script only works with the test network (STELLAR_NETWORK=${process.env.STELLAR_NETWORK}).`);
  process.exit(1);
}

// El guion no usa la base. Lo que manda a la red pasa por el turno de la cuenta que paga, y con RUMBO_REPO=postgres
// ese turno se toma en la base de DATABASE_URL: si .env.local apunta a la base de un servidor en marcha, el guion le
// sacaría el turno mientras despliega. Acá el motor queda en sqlite antes de cargar nada de src/server: el turno es
// de este proceso y no se abre ninguna base. .env.local no cambia.
const repoInEnv = process.env.RUMBO_REPO;
process.env.RUMBO_REPO = "sqlite";

const { Asset, Keypair, Networks, Operation, StrKey, TransactionBuilder, rpc, xdr } = await import("@stellar/stellar-sdk");
const stellar = await import("../src/server/stellar.ts");

const KEYS = [
  ["STELLAR_SPONSOR_SECRET", "Server (pays the network fees)", "sponsor"],
  ["STELLAR_GATE_SECRET", "Gate (signs check-ins and redemptions)", "gate"],
  ["STELLAR_ORGANIZER_SECRET", "Organizer of the sample event", "organizer"],
  ["STELLAR_TREASURY_SECRET", "Rumbo (receives the fee)", "treasury"],
];

// ---------- Qué despliegue le sirve a esta máquina ----------

const SAMPLE_PATH = join(APP_DIR, "..", "contracts", "rumbo-pass", "deploy", "testnet.json");
/** Lo que queda en RUMBO_DEPLOY_JSON: relativo a la carpeta app, que es desde donde corren la app y los scripts. */
const LOCAL_ENV_VALUE = "./data/despliegue-local.json";
const LOCAL_PATH = resolve(APP_DIR, LOCAL_ENV_VALUE);
/** El despliegue propio se arma acá y pasa a su lugar recién cuando está entero. */
const WORK_PATH = join(dirname(LOCAL_PATH), "despliegue-local.en-curso.json");
/** Los dos contratos de muestra. El cupo es el del evento de seed.mjs: la credencial, el panel y el contrato dicen el mismo. */
const SAMPLE_EVENTS = {
  paid: { label: "paid", price: 10, capacity: 200, benefits: 2 },
  free: { label: "free", price: 0, capacity: 200, benefits: 1 },
};

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
const publicOf = (name) => (process.env[name] ? Keypair.fromSecret(process.env[name]).publicKey() : null);

const sample = readJson(SAMPLE_PATH);
// El de muestra, si sirve con estas llaves; si no, uno propio. Y con qué llaves no se arma uno propio (lib/despliegue.mjs).
const mode = deployMode({
  sample,
  circle: stellar.CIRCLE_TEST_USDC.issuer,
  keys: Object.fromEntries(Object.entries(KEY_NAMES).map(([name, envName]) => [name, publicOf(envName)])),
  configured: process.env.RUMBO_DEPLOY_JSON ? resolve(APP_DIR, process.env.RUMBO_DEPLOY_JSON) : null,
  localPath: LOCAL_PATH,
});
const own = mode.own;

// ---------- Escribir .env.local, y qué pasa si algo falla ----------

/** Con despliegue propio, lo que va a .env.local se junta acá y se escribe al final, todo junto. */
const pendingEnv = {};
function saveEnv(values) {
  if (!own) return upsertEnv(values);
  Object.assign(pendingEnv, values);
  for (const [name, value] of Object.entries(values)) process.env[name] = value;
}

/** Un problema que no se arregla reintentando: el mensaje dice qué hacer. */
class SetupError extends Error {}

function describe(error) {
  const parts = [];
  for (let e = error, depth = 0; e && depth < 3; e = e.cause, depth++) {
    const text = typeof e === "object" ? String(e.message ?? "") : String(e);
    const code = typeof e === "object" && e.code ? ` (${e.code})` : "";
    if (text || code) parts.push(`${text}${code}`.trim());
  }
  return parts.join(": ").slice(0, 400) || "no more detail";
}

/** En qué andaba el script, para decirlo si falla. */
let step = "preparing the keys";
/** Con despliegue propio: si .env.local ya se escribió, entero. */
let saved = false;

function fail(error) {
  clearTimeout(watchdog);
  rmSync(WORK_PATH, { force: true });
  if (own && !saved && !envExisted) rmSync(ENV_PATH, { force: true });
  if (error instanceof SetupError) {
    console.error(`\nSetup could not finish: ${error.message}`);
  } else {
    console.error(`\nSetup could not finish: something failed while ${step}.`);
    console.error(`  ${describe(error)}`);
    console.error(`It is almost always the Stellar testnet or friendbot, which sometimes do not answer (https://status.stellar.org). Wait a minute and run ${fromDemo ? "the same command" : "pnpm setup:dev"} again.`);
  }
  console.error(own && !saved ? "Neither .env.local nor the previous deployment changed: everything is as it was." : "What was already done stays done: the next run continues from there.");
  process.exit(1);
}

/** Si la red deja un pedido colgado, el script no espera para siempre. */
const MAX_MINUTES = 5;
const watchdog = setTimeout(() => fail(new Error(`${MAX_MINUTES} minutes went by and the network did not finish answering`)), MAX_MINUTES * 60_000);
watchdog.unref();

// ---------- El USDC de prueba ----------

/** Lo que cuesta una entrada de muestra: con esto se comprueba que el USDC de Circle se puede comprar. */
const SAMPLE_PRICE = 10;

/**
 * El USDC con el que cobra el despliegue propio. El de Circle si se puede comprar ahora con XLM; si no, uno que emite
 * este clon con una llave suya, y lo dice en una línea. La app hace lo mismo con los dos (buyUsdc, src/server/stellar.ts).
 */
async function chooseUsdc() {
  const circle = stellar.CIRCLE_TEST_USDC;
  let problem = null;
  let price = null;
  try {
    price = (await stellar.quoteUsdc(SAMPLE_PRICE, new Asset(circle.code, circle.issuer))).xlm / SAMPLE_PRICE;
  } catch (error) {
    if (!(error instanceof stellar.UsdcUnavailable)) throw error;
    problem = error.reason;
  }
  if (usdcOfClone({ problem, previous: readJson(LOCAL_PATH)?.asset?.issuer ?? null, circle: circle.issuer }) === "circle") {
    console.log(price === null ? "Kept      Circle's test USDC: its price did not load now, and it is what this clone already used" : `Exists    Circle's test USDC: ${price.toFixed(2)} test XLM each on the testnet now`);
    return { code: circle.code, issuer: circle.issuer, contract: circle.contract };
  }
  const why = { no_path: "nobody sells it on the testnet right now", price: "its price on the testnet is out of range right now" }[problem] ?? "its price on the testnet did not load";
  console.log(`Fallback  Circle's test USDC cannot be bought (${why}): this clone issues a test USDC of its own, and the rest works the same`);
  if (!process.env.STELLAR_ISSUER_SECRET) saveEnv({ STELLAR_ISSUER_SECRET: Keypair.random().secret() });
  const issuer = Keypair.fromSecret(process.env.STELLAR_ISSUER_SECRET).publicKey();
  await stellar.fundWithFriendbot(issuer);
  const asset = new Asset(circle.code, issuer);
  const contract = asset.contractId(Networks.TESTNET);
  if (!(await sacExists(contract))) await deploySacWithSdk(asset);
  console.log(`Deployed  The test USDC of this clone: ${contract}`);
  return { code: circle.code, issuer, contract };
}

async function sacExists(sacId) {
  try {
    await stellar.getRpc().getContractData(sacId, xdr.ScVal.scvLedgerKeyContractInstance(), rpc.Durability.Persistent);
    return true;
  } catch {
    return false;
  }
}

/** Despliega el contrato del activo desde acá, con la cuenta que paga: ninguna llave sale de este proceso. */
async function deploySacWithSdk(asset) {
  const server = stellar.getRpc();
  const sponsor = stellar.getSponsor();
  const account = await server.getAccount(sponsor.publicKey());
  const tx = new TransactionBuilder(account, { fee: stellar.INCLUSION_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.createStellarAssetContract({ asset }))
    .setTimeout(60)
    .build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(sponsor);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(`the network did not accept the deployment of the asset: ${sent.errorResult?.result.type}`);
  const final = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`the deployment of the asset was not confirmed (${final.status})`);
}

// ---------- El despliegue propio ----------

/**
 * Deja en data/despliegue-local.json un despliegue que sirve con las llaves de esta máquina, y lo devuelve.
 * Lo que ya había y sirve se queda: un contrato se vuelve a desplegar solo si falta, si es de otro código, si acepta
 * otra puerta u otro USDC, o si se llenó. `deployed` dice cuáles se desplegaron ahora.
 */
async function ownDeployment({ keypairs, usdc }) {
  step = "checking this clone's own deployment";
  if (!sample || typeof sample.wasmHash !== "string") {
    throw new SetupError("a deployment of its own needs contracts/rumbo-pass/deploy/testnet.json, which says what contract code is already on the testnet.");
  }
  const accounts = {
    organizer: keypairs.STELLAR_ORGANIZER_SECRET.publicKey(),
    treasury: keypairs.STELLAR_TREASURY_SECRET.publicKey(),
    gate: keypairs.STELLAR_GATE_SECRET.publicKey(),
    sponsor: keypairs.STELLAR_SPONSOR_SECRET.publicKey(),
  };
  // Cómo es cada contrato de muestra: precio y beneficios como en el despliegue de muestra, así el seed y las pruebas
  // andan igual. El cupo no: el de muestra lo comparten muchas corridas y es de mil.
  const specs = {};
  for (const [name, fallback] of Object.entries(SAMPLE_EVENTS)) {
    const from = sample.events?.[name];
    specs[name] = from
      ? { label: fallback.label, price: stellar.fromStroops(from.price ?? "0"), capacity: fallback.capacity, benefits: Number(from.benefits ?? fallback.benefits) }
      : fallback;
  }

  /**
   * Lo que dice el contrato en la red, si sirve con estas llaves; null si no existe o no sirve. Un id mal formado en
   * el archivo es un contrato que falta. Si la red no pudo contestar (cualquier otro error), no se decide nada: el
   * guion termina y se corre de nuevo, en vez de desplegar otro contrato y dejar colgado al que sí servía.
   */
  async function serving(contractId, spec) {
    if (!StrKey.isValidContract(contractId)) return null;
    let info;
    try {
      info = await stellar.rumboPass.info(contractId);
    } catch (error) {
      if (stellar.isContractError(error) && saysNotOurContract(error)) return null;
      throw error;
    }
    const fits =
      info.gate === accounts.gate &&
      info.organizer === accounts.organizer &&
      info.treasury === accounts.treasury &&
      info.asset === usdc.contract &&
      info.price === stellar.toStroops(spec.price) &&
      info.capacity >= spec.capacity && // los clones de antes tienen uno de mil, con sus inscripciones: sigue sirviendo
      info.benefits === spec.benefits &&
      info.issued < info.capacity;
    return fits ? info : null;
  }
  const entry = (contract, spec, info) => ({
    contract,
    price: stellar.toStroops(spec.price).toString(),
    feeBps: info.fee_bps,
    capacity: info.capacity,
    benefits: spec.benefits,
    explorer: `https://stellar.expert/explorer/testnet/contract/${contract}`,
  });

  const previous = readJson(LOCAL_PATH);
  const local = {
    network: "testnet",
    networkPassphrase: Networks.TESTNET,
    rpcUrl: process.env.STELLAR_RPC_URL || sample.rpcUrl,
    horizonUrl: process.env.STELLAR_HORIZON_URL || sample.horizonUrl,
    friendbotUrl: process.env.STELLAR_FRIENDBOT_URL || sample.friendbotUrl,
    deployedAt: previous?.deployedAt ?? null,
    wasmHash: sample.wasmHash,
    wasmBytes: sample.wasmBytes,
    asset: { code: usdc.code, issuer: usdc.issuer, contract: usdc.contract, decimals: stellar.ASSET_DECIMALS, name: sample.asset?.name },
    accounts,
    events: {},
  };

  // Lo que ya había y sirve
  const missing = [];
  for (const [name, spec] of Object.entries(specs)) {
    const before = previous?.wasmHash === sample.wasmHash ? previous?.events?.[name]?.contract : null;
    const info = typeof before === "string" ? await serving(before, spec) : null;
    if (info) local.events[name] = entry(before, spec, info);
    else missing.push(name);
  }

  if (missing.length > 0) {
    console.log(
      previous
        ? `\nThis clone's deployment (${LOCAL_ENV_VALUE}) is missing a contract that works with these keys: deploying what is missing`
        : `\nDeploying two contracts that belong to this clone, written down in ${LOCAL_ENV_VALUE}`,
    );
    step = "looking for the contract code on the testnet";
    try {
      await stellar.getRpc().getContractWasmByHash(sample.wasmHash, "hex");
    } catch (error) {
      if (error?.code !== 404) throw error;
      throw new SetupError(
        `the contract code (${sample.wasmHash}) is not on the testnet. It happens when the testnet is reset: it has to be uploaded again as contracts/rumbo-pass/README.md explains, with the new testnet.json.`,
      );
    }

    // El desplegador de la app lee el despliegue de RUMBO_DEPLOY_JSON: mientras se arma, el de trabajo.
    mkdirSync(dirname(LOCAL_PATH), { recursive: true });
    const writeWork = () => writeFileSync(WORK_PATH, `${JSON.stringify(local, null, 2)}\n`, "utf8");
    writeWork();
    process.env.RUMBO_DEPLOY_JSON = WORK_PATH;
    const { networkProvisioner } = await import("../src/server/kit/publicar.ts");
    for (const name of missing) {
      const spec = specs[name];
      step = `deploying the ${spec.label} sample contract`;
      const contract = await networkProvisioner.deploy({ price: spec.price, capacity: spec.capacity, benefits: spec.benefits, organizerAccount: null });
      const info = await serving(contract, spec);
      if (!info) throw new Error(`the ${spec.label} contract just deployed (${contract}) does not have the door and the test USDC of this clone`);
      local.events[name] = entry(contract, spec, info);
      writeWork();
      console.log(`Deployed  The ${spec.label} sample contract: ${contract}`);
    }
    local.deployedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    // En el orden del despliegue de muestra, para que los dos archivos se lean igual.
    local.events = Object.fromEntries(Object.keys(specs).map((name) => [name, local.events[name]]));
  }

  step = "saving this clone's deployment";
  if (JSON.stringify(local) !== JSON.stringify(previous)) {
    mkdirSync(dirname(LOCAL_PATH), { recursive: true });
    writeFileSync(WORK_PATH, `${JSON.stringify(local, null, 2)}\n`, "utf8");
    renameSync(WORK_PATH, LOCAL_PATH);
  }
  process.env.RUMBO_DEPLOY_JSON = LOCAL_ENV_VALUE;
  if (missing.length === 0) console.log(`Exists    This clone's two contracts: ${LOCAL_ENV_VALUE}`);
  return { local, deployed: missing };
}

// ---------- Los pasos ----------

async function main() {
  // Si el evento de muestra ya se sembró, sus entradas apuntan a los contratos de antes.
  const seeded = repoInEnv === "postgres" || existsSync(resolve(APP_DIR, process.env.RUMBO_DATA_DIR || "./data", "rumbo.db"));

  // Antes de generar una llave o de tocar la red: un despliegue propio no se arma con llaves del de muestra.
  if (mode.problem) throw new SetupError(mode.problem);

  // 1. Las llaves que falten
  const generated = {};
  for (const [name] of KEYS) {
    if (!process.env[name]) generated[name] = Keypair.random().secret();
  }
  if (Object.keys(generated).length > 0) {
    saveEnv(generated);
    if (!own) console.log(`Created   ${Object.keys(generated).join(", ")} in .env.local`);
  }
  const keypairs = Object.fromEntries(KEYS.map(([name]) => [name, Keypair.fromSecret(process.env[name])]));

  // Si el contrato ya se desplegó con otras cuentas, conviene saberlo: la app firma con las de .env.local.
  // Con despliegue propio no hay nada que avisar: se arma con las de .env.local.
  const deploy = own ? null : stellar.readDeployInfo();
  for (const [name, description, deployKey] of KEYS) {
    const expected = deploy?.accounts?.[deployKey];
    if (expected && expected !== keypairs[name].publicKey()) {
      console.warn(`Warning: ${description} in .env.local is ${keypairs[name].publicKey()}, and the contract deployment uses ${expected}.`);
    }
  }

  // 2. Fondear con friendbot
  step = "funding the accounts with friendbot";
  for (const [name, description] of KEYS) {
    const keypair = keypairs[name];
    const funded = await stellar.fundWithFriendbot(keypair.publicKey());
    console.log(`${funded ? "Funded  " : "Exists  "}  ${description}: ${keypair.publicKey()}`);
  }
  await stellar.keepSponsorFunded();

  // 3. El USDC con el que se cobra: con despliegue propio se elige; si no, el del despliegue que se usa
  step = "looking for the test USDC";
  const usdc = own ? await chooseUsdc() : stellar.getTestAsset();
  const asset = new Asset(usdc.code, usdc.issuer);
  saveEnv({ STELLAR_ASSET_CODE: usdc.code, STELLAR_ASSET_ISSUER: usdc.issuer, STELLAR_ASSET_CONTRACT: usdc.contract });

  // 4. Líneas de confianza de quien recibe pagos
  step = "adding the trustlines to the test USDC";
  const receivers = [keypairs.STELLAR_ORGANIZER_SECRET, keypairs.STELLAR_TREASURY_SECRET];
  const withoutTrustline = [];
  for (const keypair of receivers) {
    if (!(await stellar.hasTrustline(keypair.publicKey(), asset))) withoutTrustline.push(keypair);
  }
  if (withoutTrustline.length > 0) {
    await stellar.submitClassic(
      withoutTrustline.map((keypair) => Operation.changeTrust({ asset, source: keypair.publicKey() })),
      withoutTrustline,
    );
    console.log(`Added     The trustline to the test ${usdc.code}, for ${withoutTrustline.length} account(s)`);
  } else {
    console.log(`Exists    The trustline to the test ${usdc.code}: the organizer and Rumbo`);
  }

  // 5. El despliegue propio, y recién ahí .env.local
  let ownResult = null;
  if (own) {
    ownResult = await ownDeployment({ keypairs, usdc });
    step = "writing .env.local";
    pendingEnv.RUMBO_DEPLOY_JSON = LOCAL_ENV_VALUE;
    const current = readEnvFile();
    const changed = Object.entries(pendingEnv).filter(([name, value]) => current[name] !== value);
    if (changed.length > 0) upsertEnv(Object.fromEntries(changed));
    saved = true;
    if (Object.keys(generated).length > 0) console.log(`Created   ${Object.keys(generated).length} test keys in app/.env.local, which git ignores`);
  }

  // Resumen
  if (fromDemo) return;
  const events = Object.entries((own ? ownResult.local.events : deploy?.events) ?? {});
  console.log(`
Done. What is in .env.local (the secret keys never leave that file):

  Server (sponsor):           ${keypairs.STELLAR_SPONSOR_SECRET.publicKey()}
  Gate (gate):                ${keypairs.STELLAR_GATE_SECRET.publicKey()}
  Organizer (organizer):      ${keypairs.STELLAR_ORGANIZER_SECRET.publicKey()}
  Rumbo (treasury):           ${keypairs.STELLAR_TREASURY_SECRET.publicKey()}
  Test USDC:                  ${usdc.code}:${usdc.issuer}${usdc.issuer === stellar.CIRCLE_TEST_USDC.issuer ? " (Circle's)" : ""}
  Its contract (SAC):         ${usdc.contract}
  rumbo-pass contracts:       ${events.length ? events.map(([name, e]) => `${name} ${e.contract}`).join("\n                              ") : "not yet (contracts/rumbo-pass/deploy/testnet.json)"}${
    own ? `\n  This clone's deployment:    ${LOCAL_ENV_VALUE} (RUMBO_DEPLOY_JSON points there, and git ignores it)` : ""
  }

Next: pnpm seed (the sample event) and pnpm dev. Or pnpm demo, which does both.
`);
  if (ownResult?.deployed.length && seeded) {
    console.log("The sample contracts are new. If the sample event already existed, run pnpm seed --refresh so that its tickets point to them.\n");
  }
}

try {
  await main();
  clearTimeout(watchdog);
} catch (error) {
  fail(error);
}
