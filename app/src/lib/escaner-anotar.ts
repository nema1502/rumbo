// POST /api/scan/anotar, del lado del escáner.
//
// La puerta avisa al servidor cada entrada apenas muestra "Entró", en segundo plano y sin esperar la respuesta: el
// servidor la anota en el espejo sin ir a la cadena y la mesa la ve en su próxima foto, en vez de esperar a que el
// sync la lleve al contrato. Si el aviso no llega (sin red, sin tiempo), no pasa nada: la entrada sigue en la cola y
// el sync la sube igual, con el mismo clientId, sin duplicarla.
//
// Una mesa, con señal y con el veredicto local en verde, pregunta antes de mostrar "Canjeado" (consultaDeCanje): el
// servidor admite el canje de una sola vez y contesta ok, "ya canjeado" con su hora, o "no quedan". Si no contesta en
// ADMIT_TIMEOUT_MS, la mesa sigue como sin red y el sync lo sube después; y por ADMIT_QUIET_MS no vuelve a preguntar,
// para que una señal mala no le sume espera a cada persona. Los tiempos viven acá, no en el componente.
import type { QueueEntry } from "./cola.ts";
import type { NoteRequest, NoteResult, ScanItem } from "./escaner-api.ts";
import { estadoDeSincronizacion, type SesionInvalida } from "./escaner-sync-estado.ts";

// Lo que le suma a cada lectura una puerta de dos firmas. Vive en su archivo, y el escáner lo toma de acá junto con el resto.
export * from "./escaner-presencia.ts";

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
  const body: NoteRequest = { token: entry.token, item: itemDe(entry) };
  try {
    void post<NoteResult>("/api/scan/anotar", body, NOTE_TIMEOUT_MS).catch(() => undefined);
  } catch {
    /* el aviso es un extra: la cola lo sube igual */
  }
}

/** El registro de la cola, como viaja: lo mismo que manda el sync, así el servidor lo encuentra por su clientId. */
function itemDe(entry: QueueEntry): ScanItem {
  const { clientId, action, passId, benefitId, scannedAt, scannerId, qr, via } = entry;
  return { clientId, action, passId, benefitId, scannedAt, scannerId, ...(qr ? { qr } : {}), ...(via ? { via } : {}) };
}

/** Lo que espera la mesa la respuesta al canje antes de seguir como sin red: dos o tres segundos. */
export const ADMIT_TIMEOUT_MS = 2_500;
/** Después de un pedido sin respuesta, cuánto no vuelve a preguntar. */
export const ADMIT_QUIET_MS = 20_000;

/**
 * Lo que dijo el servidor del canje. ok: admitido, sigue y va a la cola. already: ese pase ya canjeó ese beneficio
 * (`at`, la hora); no se guarda. sold_out: no quedan; no se guarda. sacado: a este celular lo sacaron del puesto; no
 * se entrega ni se guarda. invalida: el servidor cerró el acceso; no es falta de red. seguir: no preguntó o no decidió (sin respuesta,
 * rechazado, un error): como hoy, verde y a la cola, y el sync decide.
 */
export type RespuestaCanje = { kind: "invalida"; estado: Exclude<SesionInvalida, "sacado"> } | { kind: "revoked" } | { kind: "ok" } | { kind: "already"; at: string } | { kind: "sold_out" } | { kind: "sacado" } | { kind: "seguir" };

export interface ConsultaDeCanje {
  /** Pregunta por un canje ya armado (el mismo registro que después va a la cola). Nunca rechaza. */
  preguntar(entry: QueueEntry, post: PostJson): Promise<RespuestaCanje>;
}

/**
 * La pregunta de una mesa antes de "Canjeado", con su tiempo límite y su silencio después de un pedido sin respuesta
 * (se corta, o falla la red). Una respuesta que llega, aunque no decida, no frena la próxima pregunta.
 */
export function consultaDeCanje({ timeoutMs = ADMIT_TIMEOUT_MS, quietMs = ADMIT_QUIET_MS, now = () => Date.now() }: { timeoutMs?: number; quietMs?: number; now?: () => number } = {}): ConsultaDeCanje {
  let quietUntil = 0;
  return {
    async preguntar(entry, post) {
      if (entry.action !== "redeem" || !entry.token || now() < quietUntil) return { kind: "seguir" };
      const body: NoteRequest = { token: entry.token, item: itemDe(entry) };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limite = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      });
      try {
        const reply = await Promise.race([post<NoteResult>("/api/scan/anotar", body, timeoutMs), limite]);
        if (!reply) {
          quietUntil = now() + quietMs;
          return { kind: "seguir" };
        }
        const estado = estadoDeSincronizacion(reply.status, reply.data?.error ?? undefined);
        if (estado === "sacado") return { kind: "sacado" };
        if (estado) return { kind: "invalida", estado };
        const data = reply.status === 200 ? reply.data : null;
        if (!data || data.clientId !== entry.clientId) return { kind: "seguir" };
        if (data.status === "rejected" && data.revoked) return { kind: "revoked" };
        if (data.status === "noted") return { kind: "ok" };
        if (data.status === "already" && typeof data.at === "string") return { kind: "already", at: data.at };
        if (data.status === "sold_out") return { kind: "sold_out" };
        return { kind: "seguir" };
      } catch {
        quietUntil = now() + quietMs;
        return { kind: "seguir" };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
