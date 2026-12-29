// In English: a station's session lasts 36 hours, and an event can last three days. When the server says that it ran out, the phone asks
// for another one with the code it already has, so a door with a line in front never goes dark.
//
// La ficha de un puesto dura treinta y seis horas, y un evento puede durar tres días. Cuando el servidor dice que venció, el celular pide
// otra con el código que ya tiene: la cámara no se apaga y quien atiende no se entera. Va un pedido por vez, y si no salió no insiste por
// un rato: con los códigos de ese wifi frenados, o el servidor caído, preguntar más no ayuda.
import type { ScanSnapshot } from "./escaner-api.ts";
import { estadoDeSincronizacion, type SesionInvalida } from "./escaner-sync-estado.ts";

/** Después de un pedido que no salió, cuánto no vuelve a pedir. */
export const RENEW_QUIET_MS = 30_000;

/** Lo que devuelve `work`, o `otherwise` si en `ms` todavía no terminó. No la corta. */
async function atMost<T, U>(work: Promise<T>, ms: number, otherwise: U): Promise<T | U> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<U>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** Una foto recién bajada, con su ficha. */
export type FreshSnapshot = ScanSnapshot & { session: NonNullable<ScanSnapshot["session"]> };

type Reply = { status: number; data: ScanSnapshot | null };

export function sessionRenewal({ quietMs = RENEW_QUIET_MS, now = () => Date.now() }: { quietMs?: number; now?: () => number } = {}) {
  let inFlight: Promise<FreshSnapshot | SesionInvalida> | null = null;
  let quietUntil = 0;

  async function request(ask: () => Promise<Reply>): Promise<FreshSnapshot | SesionInvalida> {
    try {
      const { status, data } = await ask();
      if (status === 200 && data?.session?.token) return data as FreshSnapshot;
      const reason = estadoDeSincronizacion(status, (data as { error?: string } | null)?.error);
      if (reason) return reason;
    } catch {
      /* sin red: se prueba en un rato */
    }
    quietUntil = now() + quietMs;
    return "vencida";
  }

  return {
    /**
     * `ask` abre el puesto con su código. Devuelve la foto con la ficha nueva o, si no, cómo quedó el puesto: "vencida" es que esta vez no se
     * pudo. `waitMs`: hasta cuándo espera quien llama, si puede seguir sin la ficha. El pedido no se corta: le sirve a quien lo empezó.
     */
    renew(ask: () => Promise<Reply>, waitMs?: number): Promise<FreshSnapshot | SesionInvalida> {
      if (!inFlight && now() < quietUntil) return Promise.resolve("vencida");
      inFlight ??= request(ask).finally(() => {
        inFlight = null;
      });
      return waitMs === undefined ? inFlight : atMost(inFlight, waitMs, "vencida" as const);
    },
  };
}
