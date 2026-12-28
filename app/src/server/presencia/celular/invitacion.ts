// In English: a sponsor of a real event, who puts the money in and authorizes the phones at the door with a key on their own phone. The
// organizer only sends them a link.
//
// Quien auspicia un evento de verdad desde su celular. Quien organiza propone los montos y le manda un enlace secreto; el primer celular
// que lo toma pone la plata y, desde ahí, autoriza los celulares de la puerta. El panel ya no puede, y el servidor tampoco: esa llave no
// la tiene nadie más. El enlace solo no alcanza para nada de eso, porque quien organiza también lo conoce: cada paso lleva la firma.
import type { Deal, EventSponsorAction, EventSponsorState, SignRequest, SponsorAnswer, SponsorCaller } from "../../../lib/sponsor/types.ts";
import { BUSY, tryExclusive } from "../../compartido.ts";
import { isAccessKeyShaped, newAccessKey } from "../../evento/acceso.ts";
import { sponsorInvites } from "../../limites.ts";
import { getRepo, type EventRecord } from "../../repo.ts";
import { ContractError, fromStroops, walletChain } from "../../stellar.ts";
import { sponsorshipState, organizerOf, parseTerms, MAX_POOL_USDC } from "../pozo-evento.ts";
import { dropUnpaidPool, getEventGate, getEventPool, getScannerKey } from "../tablas.ts";
import { askAboutPhone, dealOf, inTurn, nextToSign, sendSigned } from "./pasos.ts";
import { phoneNetwork } from "./red.ts";
import { Refused, answering, callerOf } from "./respuesta.ts";
import { dropInvite, invitedTo, invitedWith, isTaken, markSent, markSponsor, phoneTablesReady, saveInvite, stepsOf, takeInvite, type PhoneSponsor, type TakenSponsor } from "./tablas.ts";

// ---------- Lo que hace quien organiza, desde su panel ----------

export type InviteResult = { ok: true } | { ok: false; error: "no_gate" | "closed" | "amounts" | "organizer" | "taken" | "busy" };

/**
 * Deja un enlace para que la plata la ponga quien auspicia, con los montos que se proponen. Repetirlo cambia los montos y conserva el
 * enlace, hasta que un celular lo toma. Lo que se había empezado con la cuenta de prueba, si no llegó a depositar, se suelta.
 */
export async function inviteSponsor(event: EventRecord, input: Record<string, unknown>): Promise<InviteResult> {
  const gate = await getEventGate(event.id);
  if (!gate?.contractId || !gate.closesAt || gate.autoAuthorize || !(await phoneTablesReady())) return { ok: false, error: "no_gate" };
  if (Date.parse(gate.closesAt) <= Date.now()) return { ok: false, error: "closed" };
  const terms = parseTerms(input, MAX_POOL_USDC);
  if (!terms) return { ok: false, error: "amounts" };
  const organizer = organizerOf(event);
  if (!organizer || !(await walletChain.hasTestTrustline(organizer))) return { ok: false, error: "organizer" };
  // El mismo turno que abrir con la cuenta de prueba: o se invita, o se abre.
  const outcome = await tryExclusive(`pool:${event.id}`, async (): Promise<InviteResult> => {
    const invited = await invitedTo(event.id);
    if (invited?.account) return { ok: false, error: "taken" };
    await dropUnpaidPool(event.id);
    if (await getEventPool(event.id)) return { ok: false, error: "taken" };
    await saveInvite(event.id, invited?.token ?? newAccessKey(), terms);
    return { ok: true };
  });
  return outcome === BUSY ? { ok: false, error: "busy" } : outcome;
}

/** Corta el enlace: vale mientras la plata no esté puesta ni en camino. El que se invite después es otro. */
export async function cancelInvite(eventId: string): Promise<InviteResult> {
  if (!(await phoneTablesReady())) return { ok: false, error: "no_gate" };
  return (await dropInvite(eventId)) ? { ok: true } : { ok: false, error: "taken" };
}

// ---------- La página de quien auspicia ----------

export interface Invitation {
  event: EventRecord;
  sponsor: PhoneSponsor;
  /** El trato, como lo va a firmar su celular. */
  deal: Deal;
}

/** Lo que abre ese enlace, o null si no existe o se cortó. */
export async function invitation(token: unknown): Promise<Invitation | null> {
  const sponsor = isAccessKeyShaped(token) ? await invitedWith(token) : null;
  if (!sponsor) return null;
  const [event, deal] = await Promise.all([getRepo().getEventById(sponsor.eventId), dealOf(sponsor.eventId, sponsor)]);
  return event && deal && { event, sponsor, deal };
}

const total = ({ perPerson, maxPeople }: PhoneSponsor): number => fromStroops(perPerson * BigInt(maxPeople));

/** `account`: la cuenta de quien mira. Null: abrió el enlace y su celular todavía no probó nada. */
async function stateOf({ event, sponsor, deal }: Invitation, account: string | null): Promise<EventSponsorState> {
  const isOpen = sponsor.poolId !== null;
  const isMine = account !== null && sponsor.account === account;
  const [steps, board] = await Promise.all([stepsOf(sponsor.id), isOpen ? sponsorshipState(event.id) : null]);
  const tx = (step: string) => steps.get(step)?.txHash ?? undefined;
  const isClosed = sponsor.closedAt !== null || board?.numbers?.closed === true;
  return {
    phase: isClosed ? "closed" : isOpen ? "open" : sponsor.account ? "signing" : "invited",
    isMine,
    account: sponsor.account,
    station: sponsor.station,
    deposit: total(sponsor),
    path: isOpen ? `/pozo/${deal.pool}/${sponsor.poolId}` : null,
    numbers: board?.numbers ?? null,
    waiting: board?.waiting ?? 0,
    phones: isMine ? (board?.scanners ?? []) : [],
    txs: { account: tx("account"), money: tx("money"), station: tx("station"), deposit: tx("deposit"), back: tx("back") },
  };
}

/** Lo que muestra la página antes de que el celular pruebe quién es: los montos y en qué está. */
export const invitationState = (invited: Invitation): Promise<EventSponsorState> => stateOf(invited, null);

/** Con cuánto margen se retira un celular: la red no acepta una hora que ya pasó cuando la transacción entra. */
const RETIRE_MARGIN_SECONDS = 90;
const TOO_EARLY = 205;
const ALREADY_CLOSED = 206;

/**
 * El enlace es del primer celular que empieza: si no, quien organiza, que también lo tiene, podría ponerse en su lugar después. Y se toma
 * con los montos que ese celular está mostrando: si recién cambiaron, los tiene que ver antes.
 */
async function take({ event, sponsor, deal }: Invitation, account: string, body: EventSponsorAction): Promise<void> {
  if (sponsor.account !== null || body.action !== "start") throw new Refused("taken");
  if ((["perPerson", "maxPeople", "advance"] as const).some((amount) => body.shown?.[amount] !== deal[amount])) throw new Refused("changed");
  if ((await sponsorInvites().take(event.id)) > 0) throw new Refused("too_many");
  if (!(await takeInvite(sponsor, account))) throw new Refused("taken");
}

/** Un pedido del celular de quien auspicia, con el enlace que le mandaron. */
export function sponsorEvent(token: unknown, caller: Partial<SponsorCaller>, body: EventSponsorAction): Promise<SponsorAnswer<EventSponsorState>> {
  return answering<EventSponsorState, object>(`el enlace de quien auspicia, ${body.action}`, {}, async (answer) => {
    const invited = await invitation(token);
    if (!invited) throw new Refused("closed");
    const { deal, sponsor } = invited;
    answer.deal = deal;
    const account = await callerOf(caller, deal, body.action === "look");
    try {
      if (body.action !== "look") {
        if (sponsor.account !== account) await take(invited, account, body);
        answer.sign = await act({ ...invited, sponsor: { ...sponsor, account } }, body);
      }
    } finally {
      const now = await invitation(token);
      answer.state = now && (await stateOf(now, account));
    }
  });
}

type Taken = Invitation & { sponsor: TakenSponsor };

async function act({ event, sponsor, deal }: Taken, body: EventSponsorAction): Promise<SignRequest[]> {
  switch (body.action) {
    case "start":
      return inTurn(sponsor.id, () => nextToSign(sponsor, deal));
    case "sign":
      return inTurn(sponsor.id, async () => {
        await sendSigned(sponsor, deal, body.signed);
        return nextToSign(sponsor, deal);
      });
    case "phone":
      return inTurn(sponsor.id, async () => [await askPhone({ event, sponsor, deal }, body.key, body.counts === true)]);
    case "close":
      await inTurn(sponsor.id, () => close({ event, sponsor, deal }));
      return [];
    default:
      throw new Refused("bad_request");
  }
}

/** Que lo que lee ese celular de la puerta cuente hasta que cierre, o deje de contar. Cuenta también lo que leyó desde que se puso la plata. */
async function askPhone({ event, sponsor, deal }: Taken, key: unknown, counts: boolean): Promise<SignRequest> {
  const pool = await getEventPool(event.id);
  if (!pool || sponsor.poolId === null || typeof key !== "string" || !(await getScannerKey(event.id, key))) throw new Refused("bad_request");
  const now = Math.floor(Date.now() / 1000);
  if (deal.closesAt <= now) throw new Refused("closed");
  const from = Math.floor(Date.parse(pool.createdAt) / 1000);
  return askAboutPhone(sponsor, deal, { key, from, until: counts ? deal.closesAt : now + RETIRE_MARGIN_SECONDS }, counts);
}

/** Después del cierre, que vuelva lo que sobró. Lo puede pedir cualquiera, y la plata solo puede ir a quien auspició. */
async function close({ sponsor, deal }: Taken): Promise<void> {
  if (sponsor.poolId === null) throw new Refused("bad_request");
  try {
    await phoneNetwork().close(deal.pool, sponsor.poolId, { onSubmitted: (hash) => markSent(sponsor.id, "back", hash) });
  } catch (error) {
    if (!(error instanceof ContractError)) throw error;
    if (error.rawCode === TOO_EARLY) throw new Refused("bad_request");
    if (error.rawCode !== ALREADY_CLOSED) throw error;
  }
  await markSponsor(sponsor.id, { closedAt: new Date().toISOString() });
}
