// La cuenta del stand se va abriendo después de contestar: mientras alguien lee el QR ya está lista, y quien cobra no
// espera a la red. Va en un archivo aparte porque next/server solo lo cargan las rutas.
import { after } from "next/server";
import { describeForLog } from "../log.ts";
import { prepareChannels } from "../stellar.ts";
import { readyStandAccount } from "./cuentas.ts";

export function prepareStand(standId: string): void {
  const work = async () => {
    prepareChannels();
    try {
      await readyStandAccount(standId);
    } catch (error) {
      // Al pagar se vuelve a intentar, y ahí sí se espera.
      console.warn(`[cobros] La cuenta del stand ${standId} todavía no se pudo abrir: ${describeForLog(error)}`);
    }
  };
  try {
    after(work);
  } catch {
    void work(); // Fuera de un pedido de Next (las pruebas) corre en el momento.
  }
}
