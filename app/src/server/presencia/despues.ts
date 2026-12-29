// Contar a la gente después de contestar: quien lee en la puerta no espera a la red. Va en un archivo aparte porque
// next/server solo lo cargan las rutas, y a contar.ts lo usan también los guiones.
import { afterReply } from "../after-reply.ts";
import type { PoolView } from "../pozo.ts";
import { countPeople, retirePhone } from "./contar.ts";

/** Lo llaman las rutas de un evento con puerta. */
export const countAfterReply = (eventId: string, options?: Parameters<typeof countPeople>[1]): void => afterReply(() => countPeople(eventId, options));

/** Un celular que se saca de la Puerta deja de contar. */
export const retireAfterReply = (eventId: string, scannerId: string): void => afterReply(() => retirePhone(eventId, scannerId));

/**
 * Si se cortó la red justo al contar o al cobrar, puede no haber otra lectura que lo retome: lo retoma quien mira cómo va, en
 * el panel o en la página del pozo. `pending` y `closed` son lo que dijo la red.
 */
export const resumeCounting = (eventId: string, { pending, closed }: Pick<PoolView, "pending" | "closed">): void => countAfterReply(eventId, { owed: pending > 0 && !closed });
