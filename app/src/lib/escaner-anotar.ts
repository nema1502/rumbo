// La puerta avisa al servidor cada entrada apenas muestra "Entró" (POST /api/scan/anotar), en segundo plano y sin
// esperar la respuesta: el servidor la anota en el espejo sin ir a la cadena y la mesa la ve en su próxima foto,
// en vez de esperar a que el sync la lleve al contrato. Si el aviso no llega (sin red, sin tiempo), no pasa nada:
// la entrada sigue en la cola y el sync la sube igual, con el mismo clientId, sin duplicarla.
import type { QueueEntry } from "./cola.ts";
import type { NoteRequest, NoteResult } from "./escaner-api.ts";

/** Lo que espera el aviso. Nadie lo espera en pantalla: solo corta un pedido colgado en un wifi sin salida. */
export const NOTE_TIMEOUT_MS = 8_000;

/** El POST con tiempo límite de src/lib/http.ts (el escáner le pasa el suyo; las pruebas, uno de mentira). */
export type PostJson = <T>(url: string, body: unknown, timeoutMs: number) => Promise<{ status: number; data: T | null }>;

/**
 * Manda la entrada a anotar y vuelve enseguida, sin esperar ni avisar si falla. Solo las entradas (lo demás no se
 * anota) y solo con la ficha de sesión del puesto en que se registró.
 */
export function anotarEntrada(entry: QueueEntry, post: PostJson): void {
  if (entry.action !== "checkin" || !entry.token) return;
  const { clientId, action, passId, benefitId, scannedAt, scannerId, qr, via } = entry;
  const body: NoteRequest = { token: entry.token, item: { clientId, action, passId, benefitId, scannedAt, scannerId, ...(qr ? { qr } : {}), ...(via ? { via } : {}) } };
  try {
    void post<NoteResult>("/api/scan/anotar", body, NOTE_TIMEOUT_MS).catch(() => undefined);
  } catch {
    /* el aviso es un extra: la cola lo sube igual */
  }
}
