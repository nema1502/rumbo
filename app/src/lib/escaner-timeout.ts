import { RequestTimeout } from "./http.ts";
import { measureClockOffset } from "./reloj.ts";

export async function falloDeRedAlSincronizar(error: unknown, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  return !(error instanceof RequestTimeout) || (await measureClockOffset(fetchImpl)) === null;
}

export function errorAlAgregarEnPuerta(error: unknown) {
  return error instanceof RequestTimeout ? "escaner.agregar.error.preparando" : "escaner.agregar.error.failed";
}
