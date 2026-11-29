/**
 * Una lectura que no encuentra el pase, o que lo encuentra sin entrada en una mesa de canje, pide la foto
 * fresca del puesto (`POST /api/scan/open`). En una fila eso sería un pedido por QR: el freno deja uno solo
 * en vuelo por puesto y no lo repite hasta que pasen unos segundos desde que terminó el anterior. La puerta
 * sube lo suyo cada cinco segundos, así que una foto más nueva que eso no trae nada que la anterior no
 * tuviera; y si la red está lenta, la lectura siguiente decide enseguida con la foto que hay en vez de
 * esperar otro pedido que tampoco va a llegar a tiempo.
 */
export const READ_REFRESH_MIN_GAP_MS = 5_000;

export interface ReadRefreshGate {
  /**
   * Corre `fetch` para ese puesto si no hay otro en vuelo y el anterior terminó hace al menos `minGapMs`.
   * Si no toca, devuelve null sin llamarlo. Un pedido que falla también cuenta: el error sigue de largo.
   */
  run<T>(station: string, fetch: () => Promise<T>): Promise<T | null>;
}

export function readRefreshGate(minGapMs = READ_REFRESH_MIN_GAP_MS, now: () => number = () => Date.now()): ReadRefreshGate {
  const inFlight = new Set<string>();
  const lastDone = new Map<string, number>();
  return {
    async run(station, fetch) {
      const last = lastDone.get(station);
      if (inFlight.has(station) || (last !== undefined && now() - last < minGapMs)) return null;
      inFlight.add(station);
      try {
        return await fetch();
      } finally {
        inFlight.delete(station);
        lastDone.set(station, now());
      }
    },
  };
}
