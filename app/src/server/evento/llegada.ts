// "Con vos somos 9": el lugar de una persona entre quienes entraron al evento. Sale de la hora en que la puerta leyó cada
// credencial (checked_in_at), la misma que usa el informe. Son cuentas: ni nombres, ni quién llegó antes.
import type { Pass } from "../repo.ts";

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

/**
 * `passes`: las credenciales del evento de `passId`. `readAt`: a qué hora la leyó la puerta, si la red todavía no lo confirmó. Es la hora
 * que va a quedar, así que ya entró y ya tiene su número: quien vuelve enseguida amanece con él.
 */
export function arrivalOf(passes: readonly Entry[], passId: string, readAt?: string): Arrival {
  const now = passes.map((pass): Entry => (pass.id === passId && pass.status === "active" && readAt ? { id: passId, status: "checked_in", checkedInAt: readAt } : pass));
  const entered = now.filter(({ status }) => status === "checked_in");
  const mine = entered.find(({ id }) => id === passId);
  return {
    inside: entered.length,
    waiting: now.filter(({ status }) => status === "active").length,
    place: mine?.checkedInAt ? entered.filter((other) => cameBefore(other, mine)).length + 1 : null,
    at: mine?.checkedInAt ?? null,
  };
}
