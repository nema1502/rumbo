import { BUSY, TurnTimeout, tryExclusive } from "../compartido.ts";
import { describeForLog } from "../log.ts";
import type { EventRecord, Pass, Repo } from "../repo.ts";
import { isContractError, OutdatedSimulation, rumboPass, SubmissionRejected, type SubmitHooks } from "../stellar.ts";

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
  /** null si no hay nada que mandar: la preparación ya contestó AlreadyHasPass, o solo se quiere saber cómo terminó un intento anterior. */
  send: ((hooks: SubmitHooks) => Promise<{ hash: string; number: number }>) | null;
}

async function issueLocked(repo: Repo, pass: Pass, issue: Issue): Promise<Pass> {
  const { account, contract, contactConsent, status, send } = issue;
  const reservation = await repo.reserveIssue(pass, contract, account);
  if (reservation === "sold_out") throw new EventFull();
  if (reservation === "changed") throw new IssueChanged("La credencial cambió durante la inscripción. Volvé a intentar.");
  let { id } = reservation;
  const activate = (owner: string, chainNumber: number, txHash?: string | null) => repo.settleIssue(pass.id, id, { account: owner, contactConsent, txHash, chainNumber });

  // Que todavía no figure no descarta un envío en curso: ni se manda otra vez ni se suelta el lugar hasta que sea seguro
  // que aquel no entró. Si no llegó a salir nada ya es seguro, y el intento viejo no puede mandar: su ficha dejó de valer.
  if (reservation.retry || !send) {
    // En este orden: al revés, podía entrar entre una pregunta y la otra.
    const lost = reservation.txHash === null || (await rumboPass.neverLanded(reservation.txHash, reservation.sentAt));
    const previous = await status(reservation.account);
    if (previous.has_pass) return activate(reservation.account, previous.number);
    if (!lost) throw new Error("La red todavía no confirma la credencial");
    if (!send) {
      await repo.settleIssue(pass.id, id, null);
      throw new Error("La credencial no llegó a la red, y su lugar quedó libre");
    }
    id = await repo.renewIssue(pass.id, id, contract, account);
  }
  let result;
  try {
    result = await send({ onSubmitted: async (hash) => { id = await repo.renewIssue(pass.id, id, contract, account, hash); } });
  } catch (error) {
    if (isContractError(error, "AlreadyHasPass")) {
      const previous = await status(account);
      if (previous.has_pass) return activate(account, previous.number, null);
    } else if (error instanceof SubmissionRejected || error instanceof OutdatedSimulation || error instanceof TurnTimeout || (isContractError(error) && error.code !== null)) {
      // ContractError sin código también puede ser un timeout posterior al envío. TurnTimeout no: quien se cansó de esperar su turno no mandó nada.
      await repo.settleIssue(pass.id, id, null);
    }
    throw error;
  }
  return activate(account, result.number, result.hash);
}

const turnOf = (pass: Pass): string => `issue:${pass.id}`;

/**
 * El turno es de la credencial, para que no se mande dos veces a la vez, y no del evento: dura lo que tarda la red, y
 * las personas saldrían de a una. El cupo no lo necesita, porque reserveIssue lo cuenta con el evento bloqueado.
 * Se renueva sólo durante la emisión, no al esperar al navegador ni al correo. La reserva en la base sobrevive a su
 * vencimiento y al reinicio del servidor.
 */
export async function issuePass(repo: Repo, pass: Pass, issue: Issue): Promise<Pass> {
  const name = turnOf(pass);
  const start = Date.now();
  for (let pause = 100; ; pause = Math.min(pause * 2, 800)) {
    const result = await tryExclusive(name, () => issueLocked(repo, pass, issue));
    if (result !== BUSY) return result;
    if (Date.now() - start > 120_000) throw new TurnTimeout(name, Date.now() - start);
    await new Promise((resolve) => setTimeout(resolve, pause + Math.random() * pause));
  }
}

/** Cuántas reservas se le preguntan a la red a la vez. */
const SETTLE_LANES = 8;

/**
 * Las inscripciones que cortó el servidor, resueltas: quien la hacía vio un error y puede no volver más. La que entró a la
 * red se activa, y la que es seguro que no entró devuelve su lugar. La que se está mandando ahora, o todavía no se sabe,
 * queda como está. Devuelve cuántas credenciales activó. Con `passId`, solo la de ese pase.
 */
export async function settleInterrupted(repo: Repo, eventId: string, passId?: string): Promise<number> {
  const queue = (await repo.listReservations(eventId)).filter(({ pass }) => passId === undefined || pass.id === passId).values();
  let activated = 0;
  const lane = async () => {
    for (const { pass, reservation: { contract, account } } of queue) {
      const ask = () => issueLocked(repo, pass, { account, contract, status: (who) => rumboPass.status(contract, who), send: null });
      try {
        if ((await tryExclusive(turnOf(pass), ask)) !== BUSY) activated++;
      } catch (error) {
        console.warn(`[inscripcion] Se cortó la inscripción del pase ${pass.id}: ${describeForLog(error)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: SETTLE_LANES }, lane));
  return activated;
}

/** Si no quedan lugares. Antes de decirlo se mira si a alguno lo tiene tomado un corte. */
export async function noSeatsLeft(repo: Repo, event: EventRecord): Promise<boolean> {
  if (!(await repo.eventFull(event))) return false;
  await settleInterrupted(repo, event.id);
  return repo.eventFull(event);
}

/** El pase que esa persona ya tenía en el evento, o null. Si lo empezó con otra entrada y no se supo cómo terminó, antes se averigua. */
export async function findStartedPass(repo: Repo, eventId: string, personId: string, ticketTypeId: string): Promise<Pass | null> {
  const pass = await repo.findPass(eventId, personId);
  if (!pass?.issuing || pass.ticketTypeId === ticketTypeId) return pass;
  await settleInterrupted(repo, eventId, pass.id);
  return repo.getPass(pass.id);
}
