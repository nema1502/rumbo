// Quién ganó el sorteo. El sorteo se hace afuera, con aleatoriedad comprobable, sobre la lista que congeló la
// pantalla en vivo (src/server/vivo.ts). Después quien organiza anota en el panel el código de la credencial que
// salió y el enlace al comprobante: si ese código está en la lista congelada, la credencial recibe el premio del
// sorteo con origen "raffle" y el enlace queda guardado para el informe (tabla raffle_winners, migración 025).
// Desde ahí la mesa de premios lo entrega una sola vez, como cualquier canje: el premio toma un lugar libre en el
// contrato del tipo de credencial que ganó (como un premio sumado desde el panel, src/server/kit/canjes.ts). Ese
// enlace no lo vuelve parte de la entrada: lo que se promete con cada entrada lo filtra src/server/evento/incluye.ts.
import { rumboPass } from "./stellar.ts";
import { isRafflePrize } from "./evento/incluye.ts";
import { BUSY } from "./compartido.ts";
import { CONTRACT_BENEFIT_SLOTS, withPublishTurn } from "./kit/publicar.ts";
import { SqlRepo, type Benefit, type EventRecord, type Repo } from "./repo.ts";
import { getFrozenRaffleList, withRaffleTransaction } from "./vivo.ts";

/** El enlace al comprobante no puede ser más largo que esto. */
export const PROOF_URL_MAX = 500;

export type RaffleWinnerError = "code" | "proof" | "no_prize" | "not_frozen" | "not_in_list" | "already" | "sold_out" | "full" | "busy";

export type RaffleWinnerResult = { ok: true; passId: string; benefit: Benefit } | { ok: false; error: RaffleWinnerError };

/** Cuántos canjes caben en el contrato de un tipo de credencial (se lee de la cadena). */
export type BenefitSlotsReader = (contractId: string) => Promise<number>;

const chainBenefitSlots: BenefitSlotsReader = async (contractId) => (await rumboPass.info(contractId)).benefits;

/** El código como se lee en voz alta o se copia: sin espacios ni guiones, en mayúsculas. */
export function normalizeRaffleCode(code: string): string {
  return code.replace(/[\s-]+/g, "").toUpperCase();
}

/** El enlace al comprobante, si es https, sin usuario ni clave y de un largo razonable; si no, null. */
export function cleanProofUrl(value: string): string | null {
  const text = value.trim();
  if (!text || text.length > PROOF_URL_MAX) return null;
  try {
    const url = new URL(text);
    // Sin usuario ni clave en el enlace (https://usuario:clave@...): el informe lo muestra tal cual.
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Anota al ganador del sorteo. Rechaza un código fuera de la lista congelada (o si no hay lista congelada), un
 * enlace que no es https, un evento sin premio del sorteo, a quien ya lo ganó y un ganador de más: el premio tiene
 * tantas unidades como su stock (una, si no tiene). Corre en el turno de publicar del evento, así dos ganadores
 * anotados a la vez no se pasan del stock ni toman el mismo lugar del contrato.
 */
export async function recordRaffleWinner(repo: Repo, event: EventRecord, input: { code: string; proofUrl: string }, readSlots: BenefitSlotsReader = chainBenefitSlots): Promise<RaffleWinnerResult> {
  const code = normalizeRaffleCode(input.code);
  if (!code) return { ok: false, error: "code" };
  const proofUrl = cleanProofUrl(input.proofUrl);
  if (!proofUrl) return { ok: false, error: "proof" };
  const prize = (await repo.listBenefits(event.id)).find(isRafflePrize);
  if (!prize) return { ok: false, error: "no_prize" };
  const list = await getFrozenRaffleList(event);
  if (!list) return { ok: false, error: "not_frozen" };
  if (!list.participants.includes(code)) return { ok: false, error: "not_in_list" };
  const pass = await repo.getPass(code);
  if (!pass || pass.eventId !== event.id) return { ok: false, error: "not_in_list" };

  const result = await withPublishTurn(event.id, async (): Promise<RaffleWinnerResult> => {
    // La consulta a la red no debe ocupar una transacción.
    const linked = await repo.listTicketTypeBenefits(pass.ticketTypeId);
    let slots = CONTRACT_BENEFIT_SLOTS;
    if (!linked.some((b) => b.id === prize.id)) {
      const type = await repo.getTicketType(pass.ticketTypeId);
      const contractId = type?.contractId ?? event.contractId;
      if (contractId) slots = await readSlots(contractId);
    }

    // Comprobar el stock bajo candado incluso si el turno venció mientras contestaba la red.
    // El lugar, el premio y su comprobante se guardan juntos o no se guarda ninguno.
    return withRaffleTransaction(event, async (tx): Promise<RaffleWinnerResult> => {
      // Mientras contestaba el contrato pudieron descongelar o reemplazar la lista.
      const frozen = await getFrozenRaffleList(event, tx);
      if (!frozen) return { ok: false, error: "not_frozen" };
      if (!frozen.participants.includes(code)) return { ok: false, error: "not_in_list" };

      const dbRepo = new SqlRepo(tx);
      const row = await tx.one(`SELECT stock FROM benefits WHERE id = ?${tx.dialect === "postgres" ? " FOR UPDATE" : ""}`, [prize.id]);
      if (!row) return { ok: false, error: "no_prize" };
      const winners = await tx.all("SELECT pass_id FROM raffle_winners WHERE benefit_id = ?", [prize.id]);
      if (winners.some((w) => w.pass_id === pass.id) || (await dbRepo.listPassBenefits(pass.id)).some((b) => b.id === prize.id)) return { ok: false, error: "already" };
      if (winners.length >= Number(row.stock ?? 1)) return { ok: false, error: "sold_out" };

      const current = await dbRepo.listTicketTypeBenefits(pass.ticketTypeId);
      if (!current.some((b) => b.id === prize.id)) {
        const index = current.reduce((max, b) => Math.max(max, b.chainIndex), -1) + 1;
        if (index >= slots) return { ok: false, error: "full" };
        await dbRepo.linkBenefit(pass.ticketTypeId, prize.id, index);
      }
      await dbRepo.grantBenefit(pass.id, prize.id, "raffle");
      const winner = [prize.id, pass.id];
      const saved = await tx.one("INSERT INTO raffle_winners (benefit_id, pass_id, event_id, proof_url, created_at) VALUES (?, ?, ?, ?, ?) RETURNING *", [...winner, event.id, proofUrl, new Date().toISOString()]);
      // Postgres se migra aparte del despliegue. Sin la 042 se anota igual: la lista ya no cambia, y su huella la pone la migración.
      if (saved && Object.hasOwn(saved, "list_sha256")) {
        await tx.run("UPDATE raffle_winners SET list_sha256 = ?, list_frozen_at = ?, list_total = ? WHERE benefit_id = ? AND pass_id = ?", [frozen.sha256, frozen.frozenAt, frozen.total, ...winner]);
      }
      return { ok: true, passId: pass.id, benefit: prize };
    });
  });
  return result === BUSY ? { ok: false, error: "busy" } : result;
}
