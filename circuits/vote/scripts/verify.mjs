// Comprueba la llave publicada sin creerle a nadie: vuelve a compilar el circuito,
// baja la fase 1, le pide la ronda a drand y compara todo con lo que usan la app y
// el contrato. Lo que no puede comprobar está dicho en CEREMONIA.md.
import { readFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import { compile, drandRound, path, phase1, repo, sha256File } from "./common.mjs";
import { ceremonyLog, showsStep } from "./transcript.mjs";
import { verifyingKeyFile, verifyingKeySource } from "./verifying-key.mjs";

const announcement = JSON.parse(readFileSync(path("ceremony-announcement.json"), "utf8"));
const zkey = repo("app/public/voto/voto.zkey");
// Git en Windows puede cambiar los finales de línea de los archivos de texto.
const text = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");

let failed = false;
function check(what, ok) {
  console.log(`${ok ? "bien" : "MAL "}  ${what}`);
  if (!ok) failed = true;
}

const { r1cs, wasm } = await compile();
check("el circuito compilado es el que se anunció", sha256File(r1cs) === announcement.circuitR1csSha256);
check("voto.wasm sale de ese circuito", sha256File(wasm) === sha256File(repo("app/public/voto/voto.wasm")));

const ptau = await phase1();
check("la fase 1 es la pública", true);
const initial = path("build/verify_0000.zkey");
await snarkjs.zKey.newZKey(r1cs, ptau, initial);
check("la llave inicial es la que se anunció", sha256File(initial) === announcement.initialZkeySha256);

// Lo mismo que `snarkjs zkey verify`, leyendo lo que dice de cada paso.
const { ok, log, contributions } = await ceremonyLog(r1cs, ptau, zkey);
check("la llave publicada sale del circuito y de la fase 1", ok);
const steps = [...announcement.steps, { kind: "beacon", ...announcement.beacon, announcedAt: announcement.announcedAt }];
check(`tiene ${steps.length} pasos y ninguno más`, contributions.length === steps.length);
for (const step of steps) {
  if (step.kind === "contribution") {
    check(`tiene el aporte de ${step.name}`, showsStep(log, step));
    continue;
  }
  const { randomness } = await drandRound(step.round);
  check(`se cerró con la ronda ${step.round} de drand`, showsStep(log, step, randomness));
  check("esa ronda se anunció antes de que saliera", new Date(step.announcedAt) < new Date(step.roundTime));
}

const vk = await snarkjs.zKey.exportVerificationKey(zkey);
check(
  "verification_key.json es la de esa llave",
  JSON.stringify(JSON.parse(text(repo("app/public/voto/verification_key.json")))) === JSON.stringify(vk),
);
check("el contrato tiene esa misma llave", text(verifyingKeyFile).replaceAll(/\s+/g, "") === verifyingKeySource(vk).replaceAll(/\s+/g, ""));

process.exit(failed ? 1 : 0);
