// How long a voter waits for the proof, with the published key and the same code that runs on the phone.
// It needs `pnpm install` in app/. From the root of the repository:   node docs/paper/proof-time.mjs
// One thread, as on the phone. It prints the median of ten proofs, for a short list and for a full one: before the proof,
// the phone rebuilds the tree of the whole list, so as not to ask anybody for its own place in it.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus } from "node:os";

const APP = new URL("../../app/", import.meta.url);
const { groth16 } = createRequire(new URL("package.json", APP))("snarkjs");
const { buildVote } = await import(new URL("src/lib/voto/prueba.ts", APP));
const { treePath } = await import(new URL("src/lib/voto/arbol.ts", APP));
const { hash2, randomNumber } = await import(new URL("src/lib/voto/poseidon.ts", APP));
const [wasm, zkey] = ["voto.wasm", "voto.zkey"].map((name) => new Uint8Array(readFileSync(new URL(`public/voto/${name}`, APP))));

for (const people of [10, 1024]) {
  const [nullifier, trapdoor] = [randomNumber(), randomNumber()];
  const leaves = [hash2(nullifier, trapdoor), ...Array.from({ length: people - 1 }, () => randomNumber())];
  const request = { nullifier: String(nullifier), trapdoor: String(trapdoor), leaves: leaves.map(String), root: String(treePath(leaves, 0).root), pollId: String(randomNumber()), choice: 1 };
  const seconds = [];
  let proof;
  for (let i = 0; i <= 10; i++) {
    const start = performance.now();
    ({ proof } = await buildVote(groth16, wasm, zkey, request));
    seconds.push((performance.now() - start) / 1000);
  }
  const [first, ...rest] = seconds;
  const median = rest.sort((a, b) => a - b)[5];
  const bytes = (proof.a + proof.b + proof.c).length / 2;
  console.log(`${String(people).padStart(4)} people on the list: ${median.toFixed(1)} s, and ${first.toFixed(1)} s the first time. The proof is ${bytes} bytes`);
}
console.log(`Node ${process.versions.node}, ${cpus()[0].model.trim()}`);
await globalThis.curve_bls12381?.terminate();
