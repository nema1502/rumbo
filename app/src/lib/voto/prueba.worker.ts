// El Web Worker que arma la prueba: la pantalla sigue viva mientras el celular hace la cuenta. Los archivos casi siempre
// ya se bajaron al anotarse (archivos.ts); el probador se baja recién acá.
import { groth16 } from "snarkjs";
import { downloadFile, PROOF_FILES } from "./archivos.ts";
import { buildVote, ProofError } from "./prueba.ts";
import type { ProofReply, ProofRequest } from "./tipos.ts";

const reply = (message: ProofReply) => postMessage(message);

addEventListener("message", async (event: MessageEvent<ProofRequest>) => {
  try {
    reply({ type: "step", step: "downloading" });
    const [wasm, zkey] = await Promise.all([downloadFile(PROOF_FILES[0]), downloadFile(PROOF_FILES[1])]);
    reply({ type: "step", step: "building" });
    reply({ type: "done", vote: await buildVote(groth16, wasm, zkey, event.data) });
  } catch (error) {
    // Nada de lo que falló va a la consola: el mensaje del probador puede traer los secretos.
    reply({ type: "error", problem: error instanceof ProofError ? error.problem : "failed" });
  }
});
