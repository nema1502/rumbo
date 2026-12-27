// Contar a la gente después de contestar: quien lee en la puerta no espera a la red. Va en un archivo aparte porque
// next/server solo lo cargan las rutas, y a contar.ts lo usan también los guiones.
import { after } from "next/server";
import { countPeople } from "./contar.ts";

/** Lo llaman las rutas de un evento con puerta. Fuera de un pedido de Next (las pruebas) corre en el momento. */
export function countAfterReply(eventId: string, options?: Parameters<typeof countPeople>[1]): void {
  try {
    after(() => countPeople(eventId, options));
  } catch {
    void countPeople(eventId, options);
  }
}
