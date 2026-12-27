// Saca las constantes de Poseidon (BLS12-381, t = 3) del mismo archivo que usa el
// contrato, la caja soroban-poseidon 28.0.0 (Apache-2.0), y las escribe para el
// circuito y para JavaScript. Así las tres partes no pueden discrepar. Ojo: el
// Poseidon de BLS12-381 de circomlibjs usa otras constantes y da otro número.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const registry = join(process.env.CARGO_HOME ?? join(homedir(), ".cargo"), "registry/src");
const file = readdirSync(registry)
  .map((dir) => join(registry, dir, "soroban-poseidon-28.0.0/src/poseidon/params.rs"))
  .find((path) => existsSync(path));
if (!file) throw new Error("falta soroban-poseidon 28.0.0: corré cargo fetch en la raíz del repositorio");
const source = readFileSync(file, "utf8");

function table(name) {
  const from = source.indexOf(`fn ${name}(`);
  const to = source.indexOf("\n}", from);
  const numbers = [...source.slice(from, to).matchAll(/0x[0-9a-f]{64}/g)].map((m) => m[0]);
  return Array.from({ length: numbers.length / 3 }, (_, i) => numbers.slice(i * 3, i * 3 + 3));
}

const MDS = table("get_mds_bls12_381_t_3");
const RC = table("get_rc_bls12_381_t_3");
if (MDS.length !== 3 || RC.length !== 64) throw new Error(`salieron ${MDS.length} filas y ${RC.length} rondas`);

const note = "// Generado por scripts/poseidon-constants.mjs desde soroban-poseidon 28.0.0. No se edita.";
const circom = (rows) => `[${rows.map((row) => `[${row.join(", ")}]`).join(",\n        ")}]`;
const js = (rows) => `[\n${rows.map((row) => `  [${row.map((n) => `${n}n`).join(", ")}],\n`).join("")}]`;
writeFileSync(
  new URL("../constants.circom", import.meta.url),
  `pragma circom 2.1.6;\n${note}\nfunction MDS() {\n    return ${circom(MDS)};\n}\nfunction ROUND_CONSTANTS() {\n    return ${circom(RC)};\n}\n`,
);
writeFileSync(
  new URL("poseidon-constants.gen.mjs", import.meta.url),
  `${note}\nexport const MDS = ${js(MDS)};\nexport const RC = ${js(RC)};\n`,
);
console.log(`constantes: ${MDS.length} filas y ${RC.length} rondas`);
