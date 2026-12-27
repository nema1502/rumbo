// "Con vos somos 9": el lugar de una persona entre quienes entraron al evento. Sale de la hora en que la puerta leyó cada
// credencial (checked_in_at), la misma que usa el informe. Son cuentas: ni nombres, ni quién llegó antes.
import { earliestIso } from "../../lib/fecha-iso.ts";
import type { CheckIn, Pass } from "../repo.ts";

export interface Arrival {
  /** Cuántas personas entraron hasta ahora, y cuántas tienen su credencial y todavía no. */
  inside: number;
  waiting: number;
  /** Cuántas habían entrado cuando entró esta, contándola. Null si la puerta todavía no la leyó. */
  place: number | null;
  /** A qué hora la leyó. */
  at: string | null;
}

type Entry = Pick<Pass, "id" | "status" | "checkedInAt">;

/** Quien entró primero va antes. Dos leídas en el mismo milisegundo no comparten lugar: las separa su código. */
function cameBefore(a: Entry, b: Entry): boolean {
  const gap = Date.parse(a.checkedInAt ?? "") - Date.parse(b.checkedInAt ?? "");
  return gap < 0 || (gap === 0 && a.id < b.id);
}

type Reading = Pick<CheckIn, "passId" | "scannedAt" | "receivedAt">;

/**
 * Las credenciales, con las que la puerta ya leyó y la red todavía no confirmó: entran a la hora de su lectura, que es la que les
 * queda cuando la red contesta. Son unos segundos, justo los de quien vuelve a su credencial apenas la leyeron.
 */
export function withReadings(passes: readonly Entry[], readings: readonly Reading[]): Entry[] {
  const times = new Map<string, string>();
  for (const { passId, scannedAt, receivedAt } of readings) {
    const at = earliestIso(scannedAt, receivedAt);
    times.set(passId, earliestIso(at, times.get(passId) ?? at));
  }
  return passes.map((pass) => {
    const at = times.get(pass.id);
    return pass.status === "checked_in" || !at ? pass : { id: pass.id, status: "checked_in", checkedInAt: at };
  });
}

/** `passes`: las credenciales del evento de `passId`. */
export function arrivalOf(passes: readonly Entry[], passId: string): Arrival {
  const entered = passes.filter(({ status }) => status === "checked_in");
  const mine = entered.find(({ id }) => id === passId);
  return {
    inside: entered.length,
    waiting: passes.filter(({ status }) => status === "active").length,
    place: mine?.checkedInAt ? entered.filter((other) => cameBefore(other, mine)).length + 1 : null,
    at: mine?.checkedInAt ?? null,
  };
}
