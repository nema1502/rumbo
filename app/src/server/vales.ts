import { createHash, randomBytes } from "node:crypto";
import { getDb, type Db } from "./base/index.ts";
import { isRafflePrize } from "./evento/incluye.ts";
import { CONTRACT_BENEFIT_SLOTS } from "./kit/publicar.ts";
import { lockPassForScan, SqlRepo } from "./repo/sql.ts";
import { hasEnded } from "./vivo/isla.ts";

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

// La misma autorización al emitir y al confirmar. En Postgres tomamos primero el evento,
// luego pase y beneficio como el escáner. En SQLite BEGIN IMMEDIATE ya tomó el turno.
async function assignment(tx: Db, eventId: string, passId: string, benefitId: string, standId: string | null, issuing: boolean) {
  const pg = tx.dialect === "postgres";
  if (pg) await tx.one("SELECT id FROM events WHERE id = ? FOR SHARE", [eventId]);
  if (await lockPassForScan(tx, passId, eventId) !== "allowed") return null;
  if (pg) await tx.one("SELECT id FROM benefits WHERE id = ? AND event_id = ? FOR UPDATE", [benefitId, eventId]);
  const repo = new SqlRepo(tx);
  const benefit = await repo.getBenefit(benefitId);
  if (!benefit || benefit.eventId !== eventId || isRafflePrize(benefit)) return null;
  const event = await repo.getEventById(eventId);
  if (!event?.published || hasEnded(event)) return null;
  const slot = await tx.one(
    `SELECT t.id AS ticket_type_id, t.contract_id, l.chain_index FROM passes p
     JOIN ticket_types t ON t.id = p.ticket_type_id AND t.event_id = p.event_id
     JOIN ticket_type_benefits l ON l.ticket_type_id = t.id
     WHERE p.id = ? AND p.status != 'pending' AND p.account IS NOT NULL AND p.account != ''
       AND l.benefit_id = ? AND l.chain_index >= 0 AND l.chain_index < ?
       AND NOT EXISTS (SELECT 1 FROM route_goals WHERE prize_benefit_id = l.benefit_id)
       AND NOT EXISTS (SELECT 1 FROM pass_benefits WHERE pass_id = p.id AND benefit_id = l.benefit_id)
     ${pg ? "FOR SHARE OF t, l" : ""}`, [passId, benefitId, CONTRACT_BENEFIT_SLOTS]);
  const contract = slot?.contract_id ?? event.contractId;
  if (!slot || !contract) return null;
  if (standId !== null) {
    if (benefit.stock === null || !await tx.one(
      `SELECT s.id FROM stands s JOIN stand_visits v ON v.stand_id = s.id AND v.event_id = s.event_id
       WHERE s.id = ? AND s.event_id = ? AND s.benefit_id = ? AND v.pass_id = ?${pg ? " FOR SHARE" : ""}`,
      [standId, eventId, benefitId, passId])) return null;
  }
  if (benefit.stock !== null) {
    // UNION cuenta una vez al pase que recibió el mismo premio por otra vía.
    // Al confirmar ya hay reserva: comprobamos si quedan unidades tras otras entregas o un cambio de tope.
    const used = await tx.one(`SELECT COUNT(*) AS n FROM (
      SELECT pass_id FROM pass_benefits WHERE benefit_id = ?
      ${issuing ? "UNION SELECT pass_id FROM vouchers WHERE benefit_id = ? AND claimed_at IS NULL" : ""}
    ) AS occupied`, issuing ? [benefitId, benefitId] : [benefitId]);
    if (Number(used?.n) >= Number(benefit.stock)) return null;
  }
  return { type: String(slot.ticket_type_id), contract: String(contract), index: Number(slot.chain_index) };
}

export async function issueVoucher(eventId: string, passId: string, benefitId: string, standId?: string): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    const slot = await assignment(tx, eventId, passId, benefitId, standId ?? null, true);
    if (!slot) return null;
    const token = randomBytes(32).toString("base64url");
    const saved = await tx.run(
      `INSERT INTO vouchers (token_hash, event_id, pass_id, benefit_id, stand_id, ticket_type_id, contract_id, chain_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      [digest(token), eventId, passId, benefitId, standId ?? null, slot.type, slot.contract, slot.index]);
    return saved === 1 ? token : null;
  });
}

export async function claimVoucher(token: string): Promise<boolean> {
  if (!/^[\w-]{43}$/.test(token)) return false;
  const hash = digest(token);
  return getDb().transaction(async (tx) => {
    const v = await tx.one("SELECT * FROM vouchers WHERE token_hash = ? AND claimed_at IS NULL", [hash]);
    if (!v) return false;
    const pass = String(v.pass_id), benefit = String(v.benefit_id);
    const slot = await assignment(tx, String(v.event_id), pass, benefit, v.stand_id === null ? null : String(v.stand_id), false);
    if (!slot || slot.type !== v.ticket_type_id || slot.contract !== v.contract_id || slot.index !== v.chain_index) return false;
    if (!await tx.run("UPDATE vouchers SET claimed_at = ? WHERE token_hash = ? AND claimed_at IS NULL", [new Date().toISOString(), hash])) return false;
    await new SqlRepo(tx).grantBenefit(pass, benefit, "manual");
    return true;
  });
}
