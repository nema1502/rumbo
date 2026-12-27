// Lanza el Web Worker que arma la prueba y lo apaga al terminar: los secretos no quedan en su memoria.
import { ProofError } from "./prueba.ts";
import type { ProofReply, ProofRequest, ProofStep, VoteBody } from "./tipos.ts";

export function proveInWorker(request: ProofRequest, onStep: (step: ProofStep) => void): Promise<VoteBody> {
  return new Promise<VoteBody>((resolve, reject) => {
    const worker = new Worker(new URL("./prueba.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<ProofReply>) => {
      if (data.type === "step") return onStep(data.step);
      worker.terminate();
      if (data.type === "done") resolve(data.vote);
      else reject(new ProofError(data.problem));
    };
    // El worker ni siquiera cargó: casi siempre, la conexión.
    worker.onerror = () => {
      worker.terminate();
      reject(new ProofError("download"));
    };
    worker.postMessage(request);
  });
}
