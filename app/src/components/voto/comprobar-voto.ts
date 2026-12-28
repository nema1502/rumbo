// Lo que este navegador sabe de un voto, y lo que dice la red de él.
import { confirmVote, voteOnChain } from "@/lib/voto/pedidos.ts";
import { dropSecrets, forgetSecrets, readLocalVote } from "@/lib/voto/secretos.ts";
import type { VoterSecrets } from "@/lib/voto/tipos.ts";

/** Lo guardado en este navegador, o null si no deja leer (cookies bloqueadas, ventana privada estricta). */
export function leer(ballotId: string, passId: string) {
  try {
    return readLocalVote(window.localStorage, ballotId, passId);
  } catch {
    return null;
  }
}

/**
 * Le pregunta a la red qué pasó con el voto de esta persona y borra los secretos si ya no sirven: porque el voto está
 * contado, o porque la votación cerró sin él. Si la red no contesta (null) quedan, y se vuelve a mirar al abrir la
 * credencial. `insistir`: el servidor dice que cerró, y el nodo podría ir unos segundos atrás.
 */
export async function enLaRed(ballotId: string, passId: string, contractId: string, secrets: VoterSecrets, insistir: boolean): Promise<"counted" | "closed" | "open" | null> {
  const mirar = insistir ? confirmVote(contractId, secrets) : voteOnChain(contractId, secrets).then((r) => r.state);
  const estado = await mirar.catch(() => null);
  if (estado === "counted") forgetSecrets(window.localStorage, ballotId, passId);
  if (estado === "closed") dropSecrets(window.localStorage, ballotId, passId);
  return estado;
}

/** Si la puerta ya la dejó entrar. Es el mismo pedido con el que la credencial se pone al día. */
export async function yaEntro(passId: string, accessKey: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/pase/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}&fuente=base`, { cache: "no-store" });
    return res.ok && ((await res.json()) as { checkedIn?: boolean }).checkedIn === true;
  } catch {
    return false;
  }
}
