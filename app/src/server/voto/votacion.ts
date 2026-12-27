// Abrir y cerrar una votación desde el panel. Cada una tiene su propio contrato, que nace con los contratos de las
// credenciales del evento adentro: solo se anota quien entró con una de ellas.
import { BUSY, tryExclusive } from "../compartido.ts";
import { BALLOT_CONTRACT_FUNCTIONS, allowEventContractInPollar } from "../pollar-politica.ts";
import type { EventRecord, Repo } from "../repo.ts";
import { solanaEnabled } from "../solana/index.ts";
import { explain, voteChain, voteErrorOf } from "./contrato.ts";
import { canCreateBallots } from "./despliegue.ts";
import { forgetCopy } from "./lectura.ts";
import { ballotsReady, getBallot, listBallots, markBallotClosed, saveBallot, type Ballot } from "./tabla.ts";

export const QUESTION_MIN = 3;
export const QUESTION_MAX = 140;
export const OPTION_MAX = 60;
export const OPTIONS_MIN = 2;
/** El tope del contrato (MAX_OPTIONS): alcanza para los equipos de una hackatón. */
export const OPTIONS_MAX = 32;
/** Con menos anotados que esto, saber quién se anotó casi alcanza para saber qué votó. El panel sugiere diez. */
export const MIN_ENROLLED_FLOOR = 5;
/** Los lugares del árbol del contrato. */
export const MIN_ENROLLED_CEILING = 1024;
/** Cada votación despliega un contrato que paga la cuenta patrocinadora. */
export const BALLOTS_PER_EVENT = 10;

export interface BallotInput {
  question: unknown;
  options: unknown;
  minEnrolled: unknown;
}

export type CreateBallotError =
  /** Este servidor no tiene votaciones (Solana, o sin el contrato subido). */
  | "not_available"
  /** El evento es un borrador, o alguna credencial todavía no tiene su contrato: primero se termina de preparar. */
  | "not_published"
  | "question"
  | "options"
  | "min_enrolled"
  | "too_many"
  | "busy"
  | "network";
export type CreateBallotResult = { ok: true; ballot: Ballot } | { ok: false; error: CreateBallotError };

const clean = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/** Las opciones limpias, o null si no sirven: de dos a treinta y dos, con texto y sin repetir. */
function cleanOptions(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length < OPTIONS_MIN || raw.length > OPTIONS_MAX) return null;
  const options = raw.map(clean);
  if (options.some((o) => !o || o.length > OPTION_MAX)) return null;
  return new Set(options.map((o) => o.toLowerCase())).size === options.length ? options : null;
}

const turnOf = (eventId: string) => `ballot:${eventId}`;

/** Las votaciones del evento, sin preguntarle nada a la red. En Solana no hay. */
export async function eventBallots(eventId: string): Promise<Ballot[]> {
  return solanaEnabled() ? [] : listBallots(eventId);
}

/** Una votación por su id. En Solana no hay. */
export async function findBallot(id: string): Promise<Ballot | null> {
  return solanaEnabled() ? null : getBallot(id);
}

/**
 * `floor` es para el evento de muestra y los recorridos, que votan de a tres. Desde el panel va siempre el de todos. `admin`,
 * para un guion que paga con otra cuenta que la del servidor, que es el que después la cierra.
 */
export async function createBallot(repo: Repo, event: EventRecord, input: BallotInput, floor = MIN_ENROLLED_FLOOR, admin?: string): Promise<CreateBallotResult> {
  if (!canCreateBallots() || !(await ballotsReady())) return { ok: false, error: "not_available" };
  const question = clean(input.question);
  if (question.length < QUESTION_MIN || question.length > QUESTION_MAX) return { ok: false, error: "question" };
  const options = cleanOptions(input.options);
  if (!options) return { ok: false, error: "options" };
  const minEnrolled = input.minEnrolled;
  if (typeof minEnrolled !== "number" || !Number.isInteger(minEnrolled) || minEnrolled < floor || minEnrolled > MIN_ENROLLED_CEILING) {
    return { ok: false, error: "min_enrolled" };
  }

  // De a una por evento: dos clics seguidos no abren dos votaciones.
  const outcome = await tryExclusive(turnOf(event.id), async (): Promise<CreateBallotResult> => {
    const types = await repo.listTicketTypes(event.id);
    const passes = types.map((t) => t.contractId ?? event.contractId);
    // La lista de contratos queda fija al nacer: quien entre con una credencial que no está ahí no podría votar.
    if (!event.published || passes.length === 0 || passes.some((p) => !p)) return { ok: false, error: "not_published" };
    if ((await listBallots(event.id)).length >= BALLOTS_PER_EVENT) return { ok: false, error: "too_many" };
    let deployed: { contractId: string; hash: string };
    try {
      deployed = await voteChain().deploy({ passes: [...new Set(passes as string[])], options: options.length, minEnrolled, ...(admin && { admin }) });
    } catch (error) {
      console.warn(`[votacion] No se pudo abrir una votación del evento ${event.id}: ${explain(error)}`);
      return { ok: false, error: "network" };
    }
    // Sin este aviso, Pollar no firma la anotación de quien entró con Google. Si falla, el resto vota igual.
    await allowEventContractInPollar(deployed.contractId, `${event.name}: votación`, undefined, BALLOT_CONTRACT_FUNCTIONS);
    return { ok: true, ballot: await saveBallot({ eventId: event.id, contractId: deployed.contractId, question, options, minEnrolled, deployTx: deployed.hash }) };
  });
  return outcome === BUSY ? { ok: false, error: "busy" } : outcome;
}

export type CloseBallotResult = { ok: true; ballot: Ballot } | { ok: false; error: "not_found" | "busy" | "network" };

/** Cierra la votación. No se reabre. Cerrarla dos veces no hace nada. */
export async function closeBallot(event: EventRecord, ballotId: string): Promise<CloseBallotResult> {
  const outcome = await tryExclusive(turnOf(event.id), async (): Promise<CloseBallotResult> => {
    const ballot = await findBallot(ballotId);
    if (!ballot || ballot.eventId !== event.id) return { ok: false, error: "not_found" };
    if (ballot.status === "closed") return { ok: true, ballot };
    try {
      await voteChain().close(ballot.contractId);
    } catch (error) {
      // Ya cerrada en la red: un cierre anterior entró y su respuesta se perdió.
      if (voteErrorOf(error) !== "Closed") {
        console.warn(`[votacion] No se pudo cerrar la votación ${ballot.id}: ${explain(error)}`);
        return { ok: false, error: "network" };
      }
    }
    forgetCopy(ballot.contractId);
    return { ok: true, ballot: (await markBallotClosed(ballot.id)) ?? ballot };
  });
  return outcome === BUSY ? { ok: false, error: "busy" } : outcome;
}
