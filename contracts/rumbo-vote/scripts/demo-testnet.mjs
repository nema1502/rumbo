// La corrida de punta a punta en la red de prueba, con pruebas verdaderas.
//
// Despliega un rumbo-pass gratis y una votación de tres opciones colgada de él.
// Tres personas entran y se anotan; una se inscribió pero no vino. Después votan,
// y se ve todo lo que la red rechaza. La cuenta rv-admin paga las comisiones de
// red: ninguna persona necesita XLM, y el voto no lleva la firma de nadie.
//
// Lo que respondió la red queda en demo/transcripcion.txt y los datos públicos,
// en deploy/testnet.json. Los secretos de los votos viven en la memoria de este
// proceso y nunca se imprimen.
//
// El código es el que compiló y firmó GitHub en una corrida verde de Contracts sobre main: se baja, se comprueba la
// firma antes de tocar la red, y deploy/testnet.json dice de qué corrida y de qué commit salió. La salida va en inglés.
//
// Uso, desde la raíz del repositorio, con gh autenticado:
//   (cd circuits/vote && pnpm install)
//   node contracts/rumbo-vote/scripts/demo-testnet.mjs ID_DE_CORRIDA_DE_CONTRACTS
// Si stellar no está en el PATH: STELLAR=/ruta/a/stellar.exe.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeProof } from "../../../circuits/vote/scripts/encoding.mjs";
import { R, hash2, merklePath } from "../../../circuits/vote/scripts/tree.mjs";
import { snarkjs } from "../../../circuits/vote/scripts/snarkjs.mjs";

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const REPO = "nema1502/rumbo";
const RUN = process.argv[2];
/** Donde quedan los WASM que se bajan de GitHub: una carpeta temporal. */
const TARGET = mkdtempSync(join(tmpdir(), "rumbo-vote-wasm-"));
/** Cuánto vive en la red el código de la votación antes de tener que renovarlo: 120 días, a cinco segundos por ledger. */
const CODE_LEDGERS = 2_073_600;
const RPC = "https://soroban-testnet.stellar.org";
const OPTIONS = 3;
const MIN_ENROLLED = 3;

const log = [];
const say = (text) => {
  console.log(text);
  log.push(text);
};

function stellar(args, { quiet = false, input } = {}) {
  // Desde la carpeta de los WASM, para que la transcripción no lleve rutas de esta máquina.
  const run = spawnSync(process.env.STELLAR ?? "stellar", args, { encoding: "utf8", input, cwd: TARGET });
  if (run.error) throw run.error;
  const output = `${run.stderr}${run.stdout}`.trim();
  if (!quiet) say(`\n$ stellar ${args.join(" ")}\n${output}`);
  return { ok: run.status === 0, output, value: run.stdout.trim() };
}
function must(result) {
  if (!result.ok) throw new Error(`falló:\n${result.output}`);
  return result.value;
}

function gh(...args) {
  const run = spawnSync("gh", args, { encoding: "utf8", cwd: TARGET });
  if (run.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(" ")}: ${run.stderr || run.error}`);
  return run.stdout.trim();
}
/** Baja los dos WASM de esa corrida y exige la firma de GitHub, sobre main y con ese commit. Devuelve el commit. */
function signedBuild() {
  if (!/^\d+$/.test(RUN ?? "")) throw new Error("falta el id de la corrida: gh run list -R nema1502/rumbo -w contracts.yml -b main --event push --status success");
  const { headSha, headBranch, event, conclusion, workflowName } = JSON.parse(gh("run", "view", RUN, "-R", REPO, "--json", "headSha,headBranch,event,conclusion,workflowName"));
  if (workflowName !== "Contracts" || headBranch !== "main" || event !== "push" || conclusion !== "success") throw new Error("esa corrida no es una de Contracts, en verde y sobre main");
  gh("run", "download", RUN, "-R", REPO, "-n", "rumbo-pass", "-D", TARGET);
  for (const file of ["rumbo_pass.wasm", "rumbo_vote.wasm"]) {
    gh("attestation", "verify", file, "-R", REPO, "--deny-self-hosted-runners", "--signer-workflow", `${REPO}/.github/workflows/contracts.yml`, "--source-ref", "refs/heads/main", "--source-digest", headSha);
  }
  return headSha;
}

function account(name) {
  if (!stellar(["keys", "address", name], { quiet: true }).ok) {
    must(stellar(["keys", "generate", name, "--network", "testnet", "--fund"], { quiet: true }));
  }
  return must(stellar(["keys", "address", name], { quiet: true }));
}
const invoke = (id, ...args) =>
  stellar(["contract", "invoke", "--id", id, "--source", "rv-admin", "--auto-sign", "--network", "testnet", "--", ...args]);
const read = (id, ...args) =>
  JSON.parse(must(stellar(["contract", "invoke", "--id", id, "--source", "rv-admin", "--network", "testnet", "--send=no", "--", ...args])));
const upload = (name) =>
  must(stellar(["contract", "upload", "--wasm", name, "--source", "rv-admin", "--network", "testnet"]));
const deploy = (hash, ...args) =>
  must(stellar(["contract", "deploy", "--wasm-hash", hash, "--source", "rv-admin", "--network", "testnet", "--", ...args]));

/** Lo que gastó una transacción, leído de la red. */
async function cost(what, result) {
  const hash = result.output.match(/\b[0-9a-f]{64}\b/)[0];
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: { hash } });
  let tx;
  for (let i = 0; i < 20 && tx?.status !== "SUCCESS"; i++) {
    if (tx) await new Promise((resolve) => setTimeout(resolve, 1000));
    tx = (await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body })).json()).result;
  }
  const decode = (type, xdr) =>
    must(stellar(["xdr", "decode", "--type", type, "--input", "single-base64", "--output", "json"], { quiet: true, input: xdr }));
  const instructions = Number(decode("TransactionEnvelope", tx.envelopeXdr).match(/"instructions":\s*"?(\d+)/)[1]);
  const stroops = Number(decode("TransactionResult", tx.resultXdr).match(/"fee_charged":\s*"?(\d+)/)[1]);
  say(`# ${what}: ${instructions} instructions, ${(stroops / 1e7).toFixed(7)} XLM, transaction ${hash}`);
  return { tx: hash, instructions, stroops };
}

/** Un intento que la red tiene que rechazar con ese código. */
function rejected(result, code) {
  if (result.ok || !result.output.includes(`Error(Contract, #${code})`)) {
    throw new Error(`se esperaba el rechazo #${code} y la red dijo:\n${result.output}`);
  }
}

const random = () => {
  for (;;) {
    const bytes = randomBytes(32);
    bytes[0] &= 0x7f;
    const n = BigInt(`0x${bytes.toString("hex")}`);
    if (n < R) return n;
  }
};
const person = () => {
  const [nullifier, trapdoor] = [random(), random()];
  return { nullifier, trapdoor, commitment: hash2(nullifier, trapdoor) };
};
async function prove(who, leaves, pollId, choice) {
  const { root, ...path } = merklePath(leaves, leaves.findIndex((leaf) => BigInt(leaf) === who.commitment));
  const { nullifier, trapdoor } = who;
  const nullifierHash = hash2(nullifier, pollId);
  const { proof } = await snarkjs.groth16.fullProve(
    { root, nullifierHash, pollId, choice, nullifier, trapdoor, ...path },
    at("../../../app/public/voto/voto.wasm"),
    at("../../../app/public/voto/voto.zkey"),
  );
  return { root, nullifierHash, choice, proof: encodeProof(proof) };
}
const castArgs = (vote) => [
  "vote",
  "--root", String(vote.root),
  "--nullifier_hash", String(vote.nullifierHash),
  "--choice", String(vote.choice),
  "--proof", JSON.stringify(vote.proof),
];

const wasmCommit = signedBuild();
say(`# Run of ${new Date().toISOString().slice(0, 10)} on the Stellar testnet`);
say(`# The code is the one GitHub built and signed: run ${RUN}, commit ${wasmCommit}`);
const names = ["ana", "beto", "caro", "dani"];
const accounts = { admin: account("rv-admin"), gate: account("rv-gate") };
const people = Object.fromEntries(names.map((name) => [name, account(`rv-${name}`)]));

say("\n# A free event, with the rumbo-pass contract");
const passHash = upload("rumbo_pass.wasm");
const xlm = must(stellar(["contract", "id", "asset", "--asset", "native", "--network", "testnet"], { quiet: true }));
const pass = deploy(
  passHash,
  ...["--organizer", accounts.admin, "--treasury", accounts.admin, "--gate", accounts.gate, "--asset", xlm],
  ...["--price", "0", "--fee_bps", "0", "--capacity", "1000", "--benefits", "0"],
);
for (const name of names) must(invoke(pass, "register", "--attendee", `rv-${name}`));
say("\n# Ana, Beto and Caro walk in. Dani registered but never came");
for (const name of names.slice(0, 3)) must(invoke(pass, "check_in", "--attendee", `rv-${name}`, "--by", "rv-gate"));

say("\n# The vote: three options, and nobody votes until three people are on the list");
const wasm = readFileSync(join(TARGET, "rumbo_vote.wasm"));
const voteHash = upload("rumbo_vote.wasm");
if (voteHash !== createHash("sha256").update(wasm).digest("hex")) throw new Error("la red guardó otro WASM");
// Cada votación guarda lo suyo 120 días, pero el código que comparten todas lo renueva quien lo sube.
say("\n# The code all the votes share stays alive for 120 days");
must(stellar(["contract", "extend", "--wasm-hash", voteHash, "--ledgers-to-extend", String(CODE_LEDGERS), "--durability", "persistent", "--source", "rv-admin", "--network", "testnet"]));
const poll = deploy(
  voteHash,
  ...["--admin", accounts.admin, "--passes", JSON.stringify([pass])],
  ...["--options", String(OPTIONS), "--min_enrolled", String(MIN_ENROLLED)],
);
const pollId = BigInt(read(poll, "info").poll_id);

const voters = Object.fromEntries([...names, "eva"].map((name) => [name, person()]));
const costs = { enroll: [], vote: [] };
const enroll = (name) =>
  invoke(poll, "enroll", "--pass", pass, "--attendee", `rv-${name}`, "--commitment", String(voters[name].commitment));

say("\n# Ana and Beto join the list. Each one signs");
for (const name of ["ana", "beto"]) {
  const result = enroll(name);
  must(result);
  costs.enroll.push(await cost(`${name} joins the list`, result));
}
say("\n# Ana tries to vote with two people on the list: too few (TooFew, #10)");
rejected(invoke(poll, ...castArgs(await prove(voters.ana, read(poll, "leaves", "--from", "0", "--count", "256"), pollId, 1))), 10);
say("\n# Caro joins the list");
{
  const result = enroll("caro");
  must(result);
  costs.enroll.push(await cost("caro joins the list", result));
}
say("\n# Dani never walked in, so they cannot join (NotCheckedIn, #1)");
rejected(enroll("dani"), 1);

const leaves = read(poll, "leaves", "--from", "0", "--count", "256");
say("\n# Ana votes for option 1. rv-admin sends the transaction, and it does not say who voted");
{
  const result = invoke(poll, ...castArgs(await prove(voters.ana, leaves, pollId, 1)));
  must(result);
  costs.vote.push(await cost("a vote", result));
}
say("\n# Ana tries to vote again, with a new and valid proof (AlreadyVoted, #6)");
rejected(invoke(poll, ...castArgs(await prove(voters.ana, leaves, pollId, 0))), 6);
say("\n# Beto's vote with the option changed on the way (InvalidProof, #8), and then untouched");
const beto = await prove(voters.beto, leaves, pollId, 0);
rejected(invoke(poll, ...castArgs({ ...beto, choice: 2 })), 8);
{
  const result = invoke(poll, ...castArgs(beto));
  must(result);
  costs.vote.push(await cost("a vote", result));
}
say("\n# Eva is not on the list, and makes one up that includes them (UnknownRoot, #5)");
rejected(invoke(poll, ...castArgs(await prove(voters.eva, [...leaves, voters.eva.commitment], pollId, 1))), 5);

say("\n# The state, read from the contract. The vote stays open");
const info = read(poll, "info");
if (JSON.stringify(info.tally) !== "[1,1,0]") throw new Error(`conteo inesperado: ${info.tally}`);

const explorer = (id) => `https://stellar.expert/explorer/testnet/contract/${id}`;
const deployment = {
  network: "testnet",
  networkPassphrase: "Test SDF Network ; September 2015",
  rpcUrl: RPC,
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  deployedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
  wasmHash: voteHash,
  wasmBytes: wasm.length,
  wasmRun: Number(RUN),
  wasmCommit,
  accounts,
  pass: { contract: pass, wasmHash: passHash, explorer: explorer(pass) },
  polls: {
    example: {
      contract: poll,
      pollId: String(pollId),
      options: OPTIONS,
      minEnrolled: MIN_ENROLLED,
      explorer: explorer(poll),
    },
  },
  costs,
  demoAccounts: people,
};
mkdirSync(at("../deploy"), { recursive: true });
mkdirSync(at("../demo"), { recursive: true });
writeFileSync(at("../deploy/testnet.json"), `${JSON.stringify(deployment, null, 2)}\n`);
writeFileSync(at("../demo/transcripcion.txt"), `${log.join("\n")}\n`);
console.log("\ndeploy/testnet.json y demo/transcripcion.txt listos");
process.exit(0);
