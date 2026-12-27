// Contar a la gente después de contestar: quien lee en la puerta no espera a la red. Va en un archivo aparte porque
// next/server solo lo cargan las rutas, y a contar.ts lo usan también los guiones.
import { after } from "next/server";
import type { PoolView } from "../pozo.ts";
import { countPeople, retirePhone } from "./contar.ts";
import { listReadyPresences } from "./tablas.ts";

/** Fuera de un pedido de Next (las pruebas) corre en el momento. Lo que se le pasa no lanza nunca. */
function afterReply(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}

/** Lo llaman las rutas de un evento con puerta. */
export const countAfterReply = (eventId: string, options?: Parameters<typeof countPeople>[1]): void => afterReply(() => countPeople(eventId, options));

/** Un celular que se saca de la Puerta deja de contar. */
export const retireAfterReply = (eventId: string, scannerId: string): void => afterReply(() => retirePhone(eventId, scannerId));

/**
 * Si se cortó la red justo al contar o al cobrar, puede no haber otra lectura que lo retome: lo retoma quien mira cómo va, en
 * el panel o en la página del pozo. `view` es lo que dijo la red. Sin nada pendiente, no hace nada.
 */
export async function resumeCounting(eventId: string, view: Pick<PoolView, "pending" | "closed">): Promise<void> {
  const owed = view.pending > 0 && !view.closed;
  if (owed || (await listReadyPresences(eventId)).length > 0) countAfterReply(eventId, { owed });
}
