// Las votaciones del evento en la credencial. En el servidor solo se mira qué votaciones hay; el resto lo hace el
// celular (VotacionesAlDia). Envuelve la credencial para poder avisar en su pantalla. En Solana no hay votaciones: sale
// la credencial sola. Si falla la lectura también, y las votaciones aparecen cuando el celular vuelva a preguntar.
import type { ReactNode } from "react";
import type { EventCoverData } from "@/components/world/cover/event-island.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { describeForLog } from "@/server/log.ts";
import { getRepo } from "@/server/repo.ts";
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
    <VotacionesAlDia
      initial={ballots.map(({ id, question, status }) => ({ id, question, status }))}
      island={ballots.length > 0 ? await islandOf(eventId) : undefined}
      passId={passId}
      accessKey={accessKey}
      checkedIn={checkedIn}
      pollarKey={pollarPublishableKey()}
      {...(muestra ? { muestra } : {})}
    >
      {children}
    </VotacionesAlDia>
  );
}

/** El mundo del evento, para que se vote ahí. Es un adorno: si no se pudo leer, se vota igual. */
async function islandOf(eventId: string): Promise<EventCoverData | undefined> {
  const event = await getRepo().getEventById(eventId).catch(() => null);
  return event ? eventCover(event) : undefined;
}
