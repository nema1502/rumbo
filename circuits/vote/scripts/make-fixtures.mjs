// Hace las pruebas verdaderas con las que se prueba el contrato y las deja en
// contracts/rumbo-vote/src/fixtures.rs. Hay que volver a correrlo si cambia la
// llave. Los secretos salen de un texto fijo: son de mentira y son públicos.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import { repo } from "./common.mjs";
import { encodeProof } from "./encoding.mjs";
import { R, hash2, merklePath } from "./tree.mjs";

const digest = (data) => createHash("sha256").update(data).digest();
const secret = (text) => BigInt(`0x${digest(`rumbo-vote fixture ${text}`).toString("hex")}`) % R;
const person = (name) => {
  const nullifier = secret(`${name} nullifier`);
  const trapdoor = secret(`${name} trapdoor`);
  return { nullifier, trapdoor, commitment: hash2(nullifier, trapdoor) };
};
const [ana, beto, caro, dani, eva] = ["ana", "beto", "caro", "dani", "eva"].map(person);

/** Lo mismo que hace el contrato con su dirección, acá una de 32 bytes iguales:
 *  el sha256 de su XDR (ScVal de tipo dirección, de contrato) sin tres bits. */
function pollId(byte) {
  const address = Buffer.concat([Buffer.from([0, 0, 0, 18, 0, 0, 0, 1]), Buffer.alloc(32, byte)]);
  const id = digest(address);
  id[0] &= 0x1f;
  return BigInt(`0x${id.toString("hex")}`);
}
const POLL = 1;
const OTHER_POLL = 2;

const hex32 = (n) => BigInt(n).toString(16).padStart(64, "0");
const bytes = (hex) => `*b"${hex.match(/../g).map((b) => `\\x${b}`).join("")}"`;

async function vote(who, leaves, poll, choice) {
  const { root, ...path } = merklePath(leaves, leaves.indexOf(who.commitment));
  const input = {
    root,
    nullifierHash: hash2(who.nullifier, poll),
    pollId: poll,
    choice,
    nullifier: who.nullifier,
    trapdoor: who.trapdoor,
    ...path,
  };
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    repo("app/public/voto/voto.wasm"),
    repo("app/public/voto/voto.zkey"),
  );
  if (publicSignals.join() !== [root, input.nullifierHash, poll, choice].join()) {
    throw new Error("cambió el orden de las señales públicas");
  }
  const { a, b, c } = encodeProof(proof);
  return `Vote {
    root: ${bytes(hex32(root))},
    nullifier_hash: ${bytes(hex32(input.nullifierHash))},
    choice: ${choice},
    a: ${bytes(a)},
    b: ${bytes(b)},
    c: ${bytes(c)},
}`;
}

const three = [ana, beto, caro].map((p) => p.commitment);
const votes = {
  "Ana, la opción 1.": ["ANA", await vote(ana, three, pollId(POLL), 1)],
  "Ana otra vez, con una prueba nueva y buena para la opción 0.": ["ANA_AGAIN", await vote(ana, three, pollId(POLL), 0)],
  "Beto, la opción 0.": ["BETO", await vote(beto, three, pollId(POLL), 0)],
  "Caro, la opción 2, pero para la otra votación.": ["CARO_OTHER_POLL", await vote(caro, three, pollId(OTHER_POLL), 2)],
  "Eva, que no está anotada, con un árbol propio donde sí está.": [
    "EVA_OWN_TREE",
    await vote(eva, [...three, eva.commitment], pollId(POLL), 1),
  ],
  "Ana, con la raíz de cuando estaba sola.": ["ANA_ALONE", await vote(ana, [ana.commitment], pollId(POLL), 1)],
};

writeFileSync(
  repo("contracts/rumbo-vote/src/fixtures.rs"),
  `//! Pruebas verdaderas para las pruebas del contrato, hechas con la llave publicada.
//! Generadas por circuits/vote/scripts/make-fixtures.mjs. No se edita.

pub struct Vote {
    pub root: [u8; 32],
    pub nullifier_hash: [u8; 32],
    pub choice: u32,
    pub a: [u8; 96],
    pub b: [u8; 192],
    pub c: [u8; 96],
}

/// Las direcciones de las dos votaciones son un mismo byte repetido.
pub const POLL: u8 = ${POLL};
pub const OTHER_POLL: u8 = ${OTHER_POLL};
/// El número que le toca a la primera.
pub const POLL_ID: [u8; 32] = ${bytes(hex32(pollId(POLL)))};
/// La raíz con Ana, Beto y Caro anotados.
pub const ROOT: [u8; 32] = ${bytes(hex32(merklePath(three, 0).root))};

/// Los compromisos de Ana, Beto, Caro y Dani, en ese orden.
pub const COMMITMENTS: [[u8; 32]; 4] = [
${[ana, beto, caro, dani].map((p) => `    ${bytes(hex32(p.commitment))},\n`).join("")}];

${Object.entries(votes)
  .map(([note, [name, value]]) => `/// ${note}\npub const ${name}: Vote = ${value};\n`)
  .join("\n")}`,
);
console.log("contracts/rumbo-vote/src/fixtures.rs listo");
process.exit(0);
