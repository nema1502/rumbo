// Los dos archivos que hacen falta para armar el voto (unos 2,4 MB). Se bajan apenas la persona queda en la lista, así
// al votar ya están en el celular y no los piden todos a la vez. Se piden sin decir desde qué página.
import { ProofError } from "./prueba.ts";

/**
 * Con la huella (sha256) de cada uno, que se comprueba antes de usarlo: con otra llave el voto saldría con el lugar de
 * esta persona en la lista escrito adentro (tests/voto-tramposo.test.mjs arma una así). Cambian con la llave: son las
 * que publica circuits/vote/CEREMONIA.md.
 */
export const PROOF_FILES = [
  { path: "/voto/voto.wasm", sha256: "9d95263bbeb6c944800a48f42a6464e9ac70fea67292e547047662525115b0f2" },
  { path: "/voto/voto.zkey", sha256: "cee04d313b73221c565a0ab68f49b79b0058e30a1e337e4babf0d6e4a4e4a621" },
] as const;
/** Con la señal colgada, un pedido no falla nunca: pasado esto se avisa, y se puede probar de nuevo. */
export const DOWNLOAD_MAX_MS = 45_000;

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Con el sitio adelante: según cómo se compile la app, el Web Worker nace de un blob, y desde ahí una ruta sola no lleva a ningún lado. */
const addressOf = (path: string) => (typeof location === "undefined" ? path : location.origin + path);

export async function downloadFile(file: { path: string; sha256: string }, fetchImpl: typeof fetch = fetch, maxMs = DOWNLOAD_MAX_MS): Promise<Uint8Array> {
  try {
    // La segunda vez se saltea lo guardado en el navegador: podría ser el archivo de antes de cambiar la llave.
    for (const cache of ["default", "reload"] as const) {
      // El mismo límite corta también el cuerpo, no solo la primera respuesta.
      const response = await fetchImpl(addressOf(file.path), { credentials: "omit", referrerPolicy: "no-referrer", cache, signal: timeLimit(maxMs) });
      if (!response.ok) break;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if ((await sha256(bytes)) === file.sha256) return bytes;
    }
  } catch {
    /* sin conexión, o tardó demasiado */
  }
  throw new ProofError("download");
}

/** Deja los archivos en la memoria del navegador. Si no se puede no pasa nada: se bajan al votar. */
export async function prefetchProofFiles(fetchImpl: typeof fetch = fetch): Promise<void> {
  await Promise.allSettled(PROOF_FILES.map((file) => downloadFile(file, fetchImpl)));
}

/** Un límite de tiempo para un pedido. Los navegadores viejos no lo tienen: ahí se espera lo que tarde. */
export function timeLimit(ms: number): AbortSignal | undefined {
  return typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
}
