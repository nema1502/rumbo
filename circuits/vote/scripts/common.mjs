// Lo que comparten los guiones: rutas, hashes y las tres herramientas de afuera
// (circom, la fase 1 pública y drand), cada una con lo que hay que comprobarle.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url));
export const repo = (relative) => path(`../../${relative}`);
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const sha256File = (file) => sha256(readFileSync(file));

/** El sha256 de cada binario de circom 2.2.3, tal como lo publica GitHub. */
const CIRCOM = {
  linux: ["circom-linux-amd64", "85342c7ff332d948df7c0c50ecf201e6129349aef550ce873f3c811b79fe53a3"],
  darwin: ["circom-macos-amd64", "e006332b3fe225f11c3b87bd2debbf5d7f568d6efbde25e5a6a12cd6988c8ecb"],
  win32: ["circom-windows-amd64.exe", "e43f132ee6f0aa79b705beceb59c2a7e6a54d7bdeab917ca34e9fc1951d185e1"],
};

/** La fase 1 pública de BLS12-381, recortada a 2^12, y su blake2b del README de snarkjs. */
export const PTAU = {
  url: "https://circom.info/pot28_bls12381_0008_prepared_12.ptau",
  blake2b:
    "195a798f0f3ba1554a8602d95a0d3b463b908e825a0209f210624ab6a0f629efcd7921477a9f9fb1ba487bcdc47292db64d773cf62b5883afbc94c3eb31667b7",
};

/** quicknet, la cadena de drand que da una ronda cada tres segundos. */
export const DRAND = {
  chain: "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971",
  genesis: 1692803367,
  period: 3,
};
export const roundTime = (round) => new Date((DRAND.genesis + (round - 1) * DRAND.period) * 1000);
export async function drandRound(round) {
  const response = await fetch(`https://api.drand.sh/${DRAND.chain}/public/${round}`);
  if (!response.ok) throw new Error(`drand respondió ${response.status} para la ronda ${round}`);
  return response.json();
}

async function download(url, file, algorithm, expected) {
  if (!existsSync(file)) {
    mkdirSync(path("build"), { recursive: true });
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} respondió ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const got = createHash(algorithm).update(readFileSync(file)).digest("hex");
  if (got !== expected) throw new Error(`${file} no es el publicado: ${algorithm} ${got}`);
  return file;
}

export const phase1 = () => download(PTAU.url, path("build/pot12_bls12381.ptau"), "blake2b512", PTAU.blake2b);

/** Compila el circuito. Devuelve dónde quedaron las restricciones y el wasm. */
export async function compile() {
  const [name, hash] = CIRCOM[process.platform] ?? [];
  if (!name) throw new Error(`no hay binario de circom para ${process.platform}`);
  const url = `https://github.com/iden3/circom/releases/download/v2.2.3/${name}`;
  const circom = await download(url, path(`build/${name}`), "sha256", hash);
  chmodSync(circom, 0o755);
  execFileSync(circom, ["voto.circom", "--r1cs", "--wasm", "--O2", "--prime", "bls12381", "-o", "build"], {
    cwd: path(""),
    stdio: ["ignore", "ignore", "inherit"],
  });
  return { r1cs: path("build/voto.r1cs"), wasm: path("build/voto_js/voto.wasm") };
}
