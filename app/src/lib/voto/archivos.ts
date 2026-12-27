// Los dos archivos que hacen falta para armar el voto (unos 2,4 MB). Se bajan apenas la persona queda en la lista, así
// al votar ya están en el celular y no los piden todos a la vez. Se piden sin decir desde qué página.
import { ProofError } from "./prueba.ts";

export const PROOF_FILES = ["/voto/voto.wasm", "/voto/voto.zkey"] as const;
/** Con la señal colgada, un pedido no falla nunca: pasado esto se avisa, y se puede probar de nuevo. */
export const DOWNLOAD_MAX_MS = 45_000;

export async function downloadFile(path: string, fetchImpl: typeof fetch = fetch, maxMs = DOWNLOAD_MAX_MS): Promise<Uint8Array> {
  try {
    // El mismo límite corta también el cuerpo, no solo la primera respuesta.
    const response = await fetchImpl(path, { credentials: "omit", referrerPolicy: "no-referrer", signal: timeLimit(maxMs) });
    if (response.ok) return new Uint8Array(await response.arrayBuffer());
  } catch {
    /* sin conexión, o tardó demasiado */
  }
  throw new ProofError("download");
}

/** Deja los archivos en la memoria del navegador. Si no se puede no pasa nada: se bajan al votar. */
export async function prefetchProofFiles(fetchImpl: typeof fetch = fetch): Promise<void> {
  await Promise.allSettled(PROOF_FILES.map((path) => downloadFile(path, fetchImpl)));
}

/** Un límite de tiempo para un pedido. Los navegadores viejos no lo tienen: ahí se espera lo que tarde. */
export function timeLimit(ms: number): AbortSignal | undefined {
  return typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
}
