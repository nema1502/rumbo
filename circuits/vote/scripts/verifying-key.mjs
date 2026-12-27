// Pasa la llave de verificación de snarkjs al archivo que compila el contrato.
import { writeFileSync } from "node:fs";
import { repo } from "./common.mjs";
import { g1, g2 } from "./encoding.mjs";

const SOURCE = "contracts/rumbo-vote/src/vk.rs";
const bytes = (hex) => `*b"${hex.match(/../g).map((b) => `\\x${b}`).join("")}"`;
const constant = (name, hex) => `pub const ${name}: [u8; ${hex.length / 2}] =\n    ${bytes(hex)};\n`;

/** El texto de vk.rs para una llave de verificación. */
export function verifyingKeySource(vk) {
  if (vk.protocol !== "groth16" || vk.curve !== "bls12381") throw new Error(`llave de otro tipo: ${vk.protocol} ${vk.curve}`);
  return (
    "//! La llave de verificación, igual a app/public/voto/verification_key.json.\n" +
    "//! Generada por circuits/vote/scripts/verifying-key.mjs. No se edita.\n\n" +
    constant("ALPHA", g1(vk.vk_alpha_1)) +
    constant("BETA", g2(vk.vk_beta_2)) +
    constant("GAMMA", g2(vk.vk_gamma_2)) +
    constant("DELTA", g2(vk.vk_delta_2)) +
    `/// Un punto fijo y uno por cada señal pública.\npub const IC: [[u8; 96]; ${vk.IC.length}] = [\n` +
    vk.IC.map((point) => `    ${bytes(g1(point))},\n`).join("") +
    "];\n"
  );
}
export const verifyingKeyFile = repo(SOURCE);
export const writeVerifyingKey = (vk) => writeFileSync(verifyingKeyFile, verifyingKeySource(vk));
