import { BUSY, TurnTimeout, tryExclusive } from "../compartido.ts";
import type { Pass, Repo } from "../repo.ts";

export class EventFull extends Error {
  constructor() {
    super("No quedan lugares en el evento");
  }
}

interface Issued {
  account: string;
  txHash: string | null;
  chainNumber: number | null;
  contactConsent?: boolean;
}

function admitted(result: Pass | "sold_out" | "changed"): Pass {
  if (result === "sold_out") throw new EventFull();
  if (result === "changed") throw new Error("La credencial cambió durante la inscripción. Volvé a intentar.");
  return result;
}

/** El turno renovable reserva el último lugar mientras responde la red, no una transacción SQL.
 * Nunca espera al navegador ni al correo. Si falla, el pase pendiente no ocupa lugar y se suelta
 * el turno en finally (si cae el proceso, vence solo). tryExclusive cubre también SQLite. */
export async function issuePass(repo: Repo, pass: Pass, send: () => Promise<Issued>): Promise<Pass> {
  const name = `issue:${pass.eventId}`;
  const start = Date.now();
  for (;;) {
    const result = await tryExclusive(name, async () => {
      admitted(await repo.admitPass(pass));
      const issued = await send();
      return admitted(await repo.admitPass(pass, { ...issued, txHash: issued.txHash ?? undefined, status: "active" }));
    });
    if (result !== BUSY) return result;
    if (Date.now() - start > 120_000) throw new TurnTimeout(name, Date.now() - start);
    await new Promise((resolve) => setTimeout(resolve, 100 + Math.random() * 100));
  }
}
