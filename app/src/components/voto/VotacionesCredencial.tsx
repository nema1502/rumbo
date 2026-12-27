// Las votaciones abiertas del evento, en la credencial: una tarjeta por cada una. En el servidor solo se mira qué
// votaciones hay; el resto lo hace el celular. En Solana no hay. Si falla la lectura, la credencial sale sin la tarjeta.
import { pollarPublishableKey } from "@/server/accounts.ts";
import { describeForLog } from "@/server/log.ts";
import { eventBallots } from "@/server/voto/votacion.ts";
import { TarjetaVotacion } from "./TarjetaVotacion.tsx";

export async function VotacionesCredencial({ eventId, passId, accessKey, checkedIn }: { eventId: string; passId: string; accessKey: string; checkedIn: boolean }) {
  const ballots = await eventBallots(eventId).catch((error: unknown) => {
    console.warn(`[votacion] No se pudieron leer las votaciones de la credencial: ${describeForLog(error)}`);
    return [];
  });
  return ballots
    .filter((b) => b.status === "open")
    .map((b) => <TarjetaVotacion key={b.id} ballotId={b.id} question={b.question} passId={passId} accessKey={accessKey} checkedIn={checkedIn} pollarKey={pollarPublishableKey()} />);
}
