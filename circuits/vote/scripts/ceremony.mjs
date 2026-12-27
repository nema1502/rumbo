// La parte propia de la llave (la primera es pública). Cada aporte le mezcla un azar que nadie más conoce, y alcanza con
// que uno solo se haya olvidado para que nadie pueda inventar votos. El cierre sale de drand, para que no lo elija nadie.
//
//   node scripts/ceremony.mjs contribute "nombre"             aporta sobre la llave publicada
//   node scripts/ceremony.mjs announce archivo.zkey [minutos]  revisa ese aporte y anuncia una ronda futura de drand
//   node scripts/ceremony.mjs finish                          espera esa ronda, cierra y publica los archivos
//
// "contribute" lo puede correr cualquiera, y también .github/workflows/ceremony.yml, en una máquina que GitHub destruye
// al terminar. El azar vive solo en la memoria de ese proceso: no se muestra ni se escribe en ningún lado.
//
// Entre "announce" y "finish" se guarda ceremony-announcement.json en un commit: dice la huella de la llave aportada y
// la ronda, antes de que la ronda exista. Los primeros pasos, del 27 de diciembre de 2026, están en CEREMONIA.md.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import { DRAND, compile, drandRound, path, phase1, repo, roundTime, sha256File } from "./common.mjs";
import { ceremonyLog, showsStep } from "./transcript.mjs";
import { writeVerifyingKey } from "./verifying-key.mjs";

const ANNOUNCEMENT = path("ceremony-announcement.json");
const PUBLISHED = repo("app/public/voto/voto.zkey");
const contributed = path("build/voto_contributed.zkey");
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const readAnnouncement = () => JSON.parse(readFileSync(ANNOUNCEMENT, "utf8"));

async function contribute(name) {
  if (!name) throw new Error('falta el nombre: node scripts/ceremony.mjs contribute "nombre"');
  const { r1cs } = await compile();
  const contribution = await snarkjs.zKey.contribute(PUBLISHED, contributed, name, randomBytes(64).toString("hex"));
  const { ok } = await ceremonyLog(r1cs, await phase1(), contributed);
  if (!ok) throw new Error("la llave aportada no verifica");
  const result = { name, hash: hex(contribution), fromZkeySha256: sha256File(PUBLISHED), zkeySha256: sha256File(contributed), at: new Date().toISOString() };
  writeFileSync(path("build/contribution.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(result);
}

async function announce(file, minutes) {
  if (!file || !existsSync(file)) throw new Error("falta el archivo con el aporte: node scripts/ceremony.mjs announce archivo.zkey [minutos]");
  const before = readAnnouncement();
  const { r1cs } = await compile();
  const { ok, log, contributions } = await ceremonyLog(r1cs, await phase1(), file);
  if (!ok) throw new Error("ese archivo no sale de este circuito y de la fase 1 pública");
  // Los pasos que ya estaban publicados siguen adentro: el último cierre pasa a ser uno más.
  const steps = [...before.steps, { kind: "beacon", ...before.beacon, announcedAt: before.announcedAt }];
  for (const step of steps) {
    const { randomness } = step.kind === "beacon" ? await drandRound(step.round) : {};
    if (!showsStep(log, step, randomness)) throw new Error(`a ese archivo le falta un paso ya publicado: ${JSON.stringify(step)}`);
  }
  const added = contributions.slice(steps.length);
  if (added.length === 0) throw new Error("ese archivo no suma ningún aporte");
  if (file !== contributed) copyFileSync(file, contributed);
  const round = Math.ceil((Date.now() / 1000 + minutes * 60 - DRAND.genesis) / DRAND.period) + 1;
  const announcement = {
    circuitR1csSha256: before.circuitR1csSha256,
    phase1: before.phase1,
    initialZkeySha256: before.initialZkeySha256,
    steps: [...steps, ...added.map(({ name, hash }) => ({ kind: "contribution", name, hash }))],
    contributedZkeySha256: sha256File(contributed),
    beacon: { drandChain: DRAND.chain, round, roundTime: roundTime(round).toISOString(), iterationsExp: 10 },
    announcedAt: new Date().toISOString(),
  };
  writeFileSync(ANNOUNCEMENT, `${JSON.stringify(announcement, null, 2)}\n`);
  console.log(announcement);
}

async function finish() {
  const announcement = readAnnouncement();
  if (!existsSync(contributed) || sha256File(contributed) !== announcement.contributedZkeySha256) throw new Error("la llave aportada no es la que se anunció");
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
  if (!(await ceremonyLog(r1cs, await phase1(), closed)).ok) throw new Error("la llave cerrada no verifica");

  copyFileSync(closed, PUBLISHED);
  copyFileSync(wasm, repo("app/public/voto/voto.wasm"));
  const vk = await snarkjs.zKey.exportVerificationKey(closed);
  writeFileSync(repo("app/public/voto/verification_key.json"), `${JSON.stringify(vk, null, 1)}\n`);
  writeVerifyingKey(vk);
  console.log({ round, randomness, closingHash: hex(closing) });
  for (const file of ["voto.zkey", "voto.wasm", "verification_key.json"]) {
    console.log(`${file}  sha256 ${sha256File(repo(`app/public/voto/${file}`))}`);
  }
}

const [step, value, minutes = "10"] = process.argv.slice(2);
if (step === "contribute") await contribute(value);
else if (step === "announce") await announce(value, Number(minutes));
else if (step === "finish") await finish();
else throw new Error('uso: node scripts/ceremony.mjs contribute "nombre" | announce archivo.zkey [minutos] | finish');
process.exit(0);
