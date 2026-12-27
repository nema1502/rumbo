// La parte propia de la llave (la primera es pública), en dos pasos, para que el cierre no lo elija nadie:
//
//   node scripts/ceremony.mjs start [minutos]   aporta y anuncia una ronda futura de drand
//   node scripts/ceremony.mjs finish            espera esa ronda, cierra y publica los archivos
//
// Entre un paso y el otro se guarda ceremony-announcement.json en un commit: dice
// la huella de la llave aportada y la ronda, antes de que la ronda exista. El azar
// del aporte vive solo en la memoria de este proceso y no se escribe en ningún lado.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import { DRAND, PTAU, compile, drandRound, path, phase1, repo, roundTime, sha256File } from "./common.mjs";
import { writeVerifyingKey } from "./verifying-key.mjs";

const ANNOUNCEMENT = path("ceremony-announcement.json");
const contributed = path("build/voto_0001.zkey");
const hex = (bytes) => Buffer.from(bytes).toString("hex");

async function start(minutes) {
  if (existsSync(ANNOUNCEMENT)) throw new Error("ya hay un anuncio: una ceremonia nueva empieza por borrarlo");
  const [{ r1cs }, ptau] = [await compile(), await phase1()];
  const initial = path("build/voto_0000.zkey");
  await snarkjs.zKey.newZKey(r1cs, ptau, initial);
  const contribution = await snarkjs.zKey.contribute(initial, contributed, "Rumbo", randomBytes(64).toString("hex"));
  const round = Math.ceil((Date.now() / 1000 + minutes * 60 - DRAND.genesis) / DRAND.period) + 1;
  const announcement = {
    circuitR1csSha256: sha256File(r1cs),
    phase1: { url: PTAU.url, blake2b: PTAU.blake2b },
    initialZkeySha256: sha256File(initial),
    contributionHash: hex(contribution),
    contributedZkeySha256: sha256File(contributed),
    beacon: { drandChain: DRAND.chain, round, roundTime: roundTime(round).toISOString(), iterationsExp: 10 },
    announcedAt: new Date().toISOString(),
  };
  writeFileSync(ANNOUNCEMENT, `${JSON.stringify(announcement, null, 2)}\n`);
  console.log(announcement);
}

async function finish() {
  const announcement = JSON.parse(readFileSync(ANNOUNCEMENT, "utf8"));
  if (sha256File(contributed) !== announcement.contributedZkeySha256) throw new Error("la llave aportada no es la que se anunció");
  const { round, roundTime: at, iterationsExp } = announcement.beacon;
  const wait = new Date(at) - Date.now() + 3000;
  if (wait > 0) {
    console.log(`falta ${Math.round(wait / 1000)} s para la ronda ${round}`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  const { randomness } = await drandRound(round);
  const { r1cs, wasm } = await compile();
  const closed = path("build/voto_final.zkey");
  const closing = await snarkjs.zKey.beacon(contributed, closed, `drand quicknet ${round}`, randomness, iterationsExp);
  if (!(await snarkjs.zKey.verifyFromR1cs(r1cs, await phase1(), closed))) throw new Error("la llave cerrada no verifica");

  mkdirSync(repo("app/public/voto"), { recursive: true });
  copyFileSync(closed, repo("app/public/voto/voto.zkey"));
  copyFileSync(wasm, repo("app/public/voto/voto.wasm"));
  const vk = await snarkjs.zKey.exportVerificationKey(closed);
  writeFileSync(repo("app/public/voto/verification_key.json"), `${JSON.stringify(vk, null, 1)}\n`);
  writeVerifyingKey(vk);
  console.log({ round, randomness, closingHash: hex(closing) });
  for (const file of ["voto.zkey", "voto.wasm", "verification_key.json"]) {
    console.log(`${file}  sha256 ${sha256File(repo(`app/public/voto/${file}`))}`);
  }
}

const [step, minutes = "10"] = process.argv.slice(2);
if (step === "start") await start(Number(minutes));
else if (step === "finish") await finish();
else throw new Error("uso: node scripts/ceremony.mjs start [minutos] | finish");
process.exit(0);
