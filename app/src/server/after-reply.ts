// Lo que puede esperar a que se haya contestado: nadie se queda mirando un botón por eso. Va en un archivo aparte porque next/server solo
// lo cargan las rutas.
import { after } from "next/server";

/** Fuera de un pedido de Next (las pruebas) corre en el momento, sin que nadie lo espere. Lo que se le pasa no lanza nunca. */
export function afterReply(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}
