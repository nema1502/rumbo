// El Web Worker que arma la prueba: la pantalla sigue viva mientras el celular hace la cuenta. Los archivos y el
// probador (unos 2 MB) se bajan recién acá, al votar, y sin decir desde qué página se los pide.
import { groth16 } from "snarkjs";
import { buildVote, ProofError } from "./prueba.ts";
import type { ProofReply, ProofRequest } from "./tipos.ts";

const reply = (message: ProofReply) => postMessage(message);

async function download(path: string): Promise<Uint8Array> {
  const response = await fetch(path, { credentials: "omit", referrerPolicy: "no-referrer" }).catch(() => null);
  if (!response?.ok) throw new ProofError("download");
  const body = await response.arrayBuffer().catch(() => null);
  if (!body) throw new ProofError("download");
  return new Uint8Array(body);
}

addEventListener("message", async (event: MessageEvent<ProofRequest>) => {
  try {
    reply({ type: "step", step: "downloading" });
    const [wasm, zkey] = await Promise.all([download("/voto/voto.wasm"), download("/voto/voto.zkey")]);
    reply({ type: "step", step: "building" });
    reply({ type: "done", vote: await buildVote(groth16, wasm, zkey, event.data) });
  } catch (error) {
    // Nada de lo que falló va a la consola: el mensaje del probador puede traer los secretos.
    reply({ type: "error", problem: error instanceof ProofError ? error.problem : "failed" });
  }
});
