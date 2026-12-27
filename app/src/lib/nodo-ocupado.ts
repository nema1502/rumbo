// Un nodo de Stellar lleno no mira el pedido: contesta que se vuelva a mandar, con un error propio (-32004, "preflight
// queue full; retry later") o con 429, 502, 503 o 504. No es un error de lo que se pidió. Volver a preguntar no cambia
// nada: leer y simular no escriben, y la red reconoce una transacción firmada que ya recibió. Lo usan el servidor
// (server/stellar.ts) y el celular de quien vota (voto/nodo.ts).

/** Las esperas del servidor entre un intento y el siguiente: unos siete segundos y medio en total. */
export const BUSY_DELAYS_MS: readonly number[] = [500, 1000, 2000, 4000];

export function isBusyStatus(status: unknown): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

/** Si el cuerpo de la respuesta dice que el nodo está lleno. */
export function isBusyAnswer(body: unknown): boolean {
  const error = (body as { error?: { code?: unknown; message?: unknown } } | null | undefined)?.error;
  return Boolean(error) && (error?.code === -32004 || /retry later|queue full/i.test(String(error?.message ?? "")));
}

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Pregunta de nuevo mientras el nodo esté lleno. Si sigue así después de la última espera, devuelve (o lanza) lo que contestó. */
export async function askWhileBusy<T extends { data?: unknown }>(ask: () => Promise<T>, delaysMs: readonly number[] = BUSY_DELAYS_MS, sleep: (ms: number) => Promise<void> = sleepMs): Promise<T> {
  for (const delay of delaysMs) {
    try {
      const response = await ask();
      if (!isBusyAnswer(response.data)) return response;
    } catch (error) {
      if (!isBusyStatus((error as { response?: { status?: unknown } } | null)?.response?.status)) throw error;
    }
    await sleep(delay);
  }
  return ask();
}
