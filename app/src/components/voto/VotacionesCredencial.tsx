// Las votaciones del evento en la credencial. En el servidor solo se mira qué votaciones hay; el resto lo hace el
// celular (VotacionesAlDia). Envuelve la credencial para poder avisar arriba de todo. En Solana no hay votaciones: sale
// la credencial sola. Si falla la lectura también, y las votaciones aparecen cuando el celular vuelva a preguntar.
import type { ReactNode } from "react";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { describeForLog } from "@/server/log.ts";
import { solanaEnabled } from "@/server/solana/index.ts";
import { eventBallots } from "@/server/voto/votacion.ts";
import { VotacionesAlDia } from "./VotacionesAlDia.tsx";

/** `muestra`: solo en el evento de muestra, donde la guía trae a la persona hasta acá y la espera de vuelta. */
export async function VotacionesCredencial({ eventId, passId, accessKey, checkedIn, muestra, children }: { eventId: string; passId: string; accessKey: string; checkedIn: boolean; muestra?: true; children: ReactNode }) {
  if (solanaEnabled()) return children;
  const ballots = await eventBallots(eventId).catch((error: unknown) => {
    console.warn(`[votacion] No se pudieron leer las votaciones de la credencial: ${describeForLog(error)}`);
    return [];
  });
  return (
    <VotacionesAlDia initial={ballots.map(({ id, question, status }) => ({ id, question, status }))} passId={passId} accessKey={accessKey} checkedIn={checkedIn} pollarKey={pollarPublishableKey()} {...(muestra ? { muestra } : {})}>
      {children}
    </VotacionesAlDia>
  );
}
