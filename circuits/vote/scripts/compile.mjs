// Compila el circuito y dice los hashes, para compararlos con los de CEREMONIA.md.
import { compile, sha256File } from "./common.mjs";
const { r1cs, wasm } = await compile();
console.log(`voto.r1cs  sha256 ${sha256File(r1cs)}`);
console.log(`voto.wasm  sha256 ${sha256File(wasm)}`);
