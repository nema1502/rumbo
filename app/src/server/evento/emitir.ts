import { BUSY, TurnTimeout, tryExclusive } from "../compartido.ts";
import type { Pass, Repo } from "../repo.ts";
import { isContractError, OutdatedSimulation, SubmissionRejected } from "../stellar.ts";

export class EventFull extends Error {
  constructor() {
    super("No quedan lugares en el evento");
  }
}

export class IssueChanged extends Error {}

interface Issue {
  account: string;
  contract: string;
  contactConsent?: boolean;
  status: (account: string) => Promise<{ has_pass: boolean; number: number }>;
  /** null si la preparación ya contestó AlreadyHasPass. */
  send: (() => Promise<{ hash: string; number: number }>) | null;
}

async function issueLocked(repo: Repo, pass: Pass, issue: Issue): Promise<Pass> {
  const { account, contract, contactConsent, status, send } = issue;
  const reservation = await repo.reserveIssue(pass, contract, account);
  if (reservation === "sold_out") throw new EventFull();
  if (reservation === "changed") throw new IssueChanged("La credencial cambió durante la inscripción. Volvé a intentar.");
  const activate = (owner: string, chainNumber: number, txHash?: string) => repo.settleIssue(pass.id, reservation.id, { account: owner, contactConsent, txHash, chainNumber });

  // Que todavía no figure no descarta un envío en curso. Un reintento sólo consulta:
  // ni vuelve a emitir ni puede liberar la reserva por el fallo de otra simulación.
  // Vencida la reserva, ese envío ya no puede entrar, y se manda otra vez sin soltar el lugar. Tampoco así se cobra dos
  // veces: una entrada paga va siempre desde la misma cuenta al mismo contrato, que mira si ya tiene pase antes de cobrar.
  if (reservation.retry || !send) {
    const previous = await status(reservation.account);
    if (previous.has_pass) return activate(reservation.account, previous.number);
    if (!reservation.expired || !send) throw new Error("La red todavía no confirma la credencial");
    await repo.renewIssue(pass.id, reservation.id, contract, account);
  }
  let result;
  try {
    result = await send();
  } catch (error) {
    if (isContractError(error, "AlreadyHasPass")) {
      const previous = await status(account);
      if (previous.has_pass) return activate(account, previous.number);
    } else if (error instanceof SubmissionRejected || error instanceof OutdatedSimulation || error instanceof TurnTimeout || (isContractError(error) && error.code !== null)) {
      // ContractError sin código también puede ser un timeout posterior al envío. TurnTimeout no: quien se cansó de esperar su turno no mandó nada.
      await repo.settleIssue(pass.id, reservation.id, null);
    }
    throw error;
  }
  return activate(account, result.number, result.hash);
}

/**
 * El turno es de la credencial, para que no se mande dos veces a la vez, y no del evento: dura lo que tarda la red, y
 * las personas saldrían de a una. El cupo no lo necesita, porque reserveIssue lo cuenta con el evento bloqueado.
 * Se renueva sólo durante la emisión, no al esperar al navegador ni al correo. La reserva en la base sobrevive a su
 * vencimiento y al reinicio del servidor.
 */
export async function issuePass(repo: Repo, pass: Pass, issue: Issue): Promise<Pass> {
  const name = `issue:${pass.id}`;
  const start = Date.now();
  for (let pause = 100; ; pause = Math.min(pause * 2, 800)) {
    const result = await tryExclusive(name, () => issueLocked(repo, pass, issue));
    if (result !== BUSY) return result;
    if (Date.now() - start > 120_000) throw new TurnTimeout(name, Date.now() - start);
    await new Promise((resolve) => setTimeout(resolve, pause + Math.random() * pause));
  }
}
