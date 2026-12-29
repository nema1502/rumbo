// Los vales: un premio que quien organiza le da a alguien con un QR de un solo uso. Sale desde la fila de esa persona en el panel, ella lo
// confirma en /vale, y recién ahí el premio pasa a su credencial para retirarlo en la mesa como cualquier canje. Va siempre a la
// credencial elegida, abra quien abra el enlace, y de lo que lleva el QR se guarda solo la huella.
import { createHash, randomBytes } from "node:crypto";
import { getDb, type Db, type Row, type SqlValue } from "./base/index.ts";
import { isRafflePrize } from "./evento/incluye.ts";
import { CONTRACT_BENEFIT_SLOTS } from "./kit/publicar.ts";
import type { Benefit, EventRecord } from "./repo.ts";
import { lockPassForScan, SqlRepo } from "./repo/sql.ts";
import { hasEnded } from "./vivo/isla.ts";

/** Un premio que se puede dar a mano, y los tipos de credencial que lo pueden recibir. */
export interface Gift {
  id: string;
  name: string;
  ticketTypeIds: string[];
}

const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const isOpen = (event: EventRecord | null) => event !== null && event.published && !hasEnded(event);

/**
 * Lo que se da a mano, una fila por premio y tipo de credencial: ni el premio del sorteo ni el de la ruta de stands, con su lugar en el
 * contrato de ese tipo, y mientras quede alguno. El panel ofrece con la misma consulta con la que el vale sale y se confirma, así que lo
 * que se ofrece se puede dar. El lugar se toma al confirmar: un QR que nadie confirmó no guarda ninguno, y el de una credencial dada de
 * baja vuelve, salvo que ya lo haya retirado.
 */
function givable(db: Db, eventId: string, rest: string, params: readonly SqlValue[] = []): Promise<Row[]> {
  return db.all(
    `SELECT b.id, b.name, b.stock, t.id AS ticket_type_id, COALESCE(t.contract_id, e.contract_id) AS contract_id, l.chain_index
     FROM benefits b JOIN events e ON e.id = b.event_id
     JOIN ticket_type_benefits l ON l.benefit_id = b.id
     JOIN ticket_types t ON t.id = l.ticket_type_id AND t.event_id = b.event_id
     WHERE b.event_id = ? AND b.kind = 'prize' AND b.template_key IS NULL
       AND NOT EXISTS (SELECT 1 FROM route_goals g WHERE g.prize_benefit_id = b.id)
       AND l.chain_index >= 0 AND l.chain_index < ? AND COALESCE(t.contract_id, e.contract_id) <> ''
       AND (b.stock IS NULL OR b.stock > (
         SELECT COUNT(*) FROM pass_benefits pb JOIN passes p ON p.id = pb.pass_id
         WHERE pb.benefit_id = b.id AND (p.revoked_at IS NULL OR EXISTS (
           SELECT 1 FROM redemptions r WHERE r.pass_id = pb.pass_id AND r.benefit_id = pb.benefit_id AND r.duplicate = FALSE))))
     ${rest}`,
    [eventId, CONTRACT_BENEFIT_SLOTS, ...params],
  );
}

/**
 * Lo que el panel ofrece dar en este momento. `catalog` son los canjes del evento, que el panel ya leyó: si no se sumó ningún premio a mano,
 * que es lo de casi siempre, no se pregunta nada más.
 */
export async function availableGifts(event: EventRecord, catalog: readonly Benefit[]): Promise<Gift[]> {
  if (!isOpen(event) || !catalog.some((benefit) => benefit.kind === "prize" && !isRafflePrize(benefit))) return [];
  const gifts = new Map<string, Gift>();
  for (const row of await givable(getDb(), event.id, "ORDER BY b.sort_order, b.name, t.sort_order, t.id")) {
    const gift = gifts.get(String(row.id)) ?? { id: String(row.id), name: String(row.name), ticketTypeIds: [] };
    gift.ticketTypeIds.push(String(row.ticket_type_id));
    gifts.set(gift.id, gift);
  }
  return [...gifts.values()];
}

/**
 * Si ese premio se le puede dar a esa credencial, y con qué número de qué contrato lo va a retirar. Lo mismo al hacer el vale y al
 * confirmarlo. En Postgres se toma primero el evento, y después el pase y el beneficio, como el escáner; en SQLite, BEGIN IMMEDIATE ya
 * tomó el turno.
 */
async function assignment(tx: Db, eventId: string, passId: string, benefitId: string, standId: string | null) {
  const pg = tx.dialect === "postgres";
  if (pg) await tx.one("SELECT id FROM events WHERE id = ? FOR SHARE", [eventId]);
  if (await lockPassForScan(tx, passId, eventId) !== "allowed") return null;
  if (pg) await tx.one("SELECT id FROM benefits WHERE id = ? AND event_id = ? FOR UPDATE", [benefitId, eventId]);
  if (!isOpen(await new SqlRepo(tx).getEventById(eventId))) return null;
  const [slot] = await givable(tx, eventId,
    `AND b.id = ? AND EXISTS (SELECT 1 FROM passes p WHERE p.id = ? AND p.ticket_type_id = t.id AND p.status <> 'pending' AND p.account <> '')
     AND NOT EXISTS (SELECT 1 FROM pass_benefits own WHERE own.pass_id = ? AND own.benefit_id = b.id)
     ${pg ? "FOR SHARE OF t, l" : ""}`,
    [benefitId, passId, passId]);
  if (!slot) return null;
  // Desde un stand, solo lo suyo, con tope y a quien ya pasó por ahí.
  if (standId !== null && (slot.stock === null || !await tx.one(
    `SELECT s.id FROM stands s JOIN stand_visits v ON v.stand_id = s.id AND v.event_id = s.event_id
     WHERE s.id = ? AND s.event_id = ? AND s.benefit_id = ? AND v.pass_id = ?${pg ? " FOR SHARE" : ""}`,
    [standId, eventId, benefitId, passId]))) return null;
  return { benefit: String(slot.name), type: String(slot.ticket_type_id), contract: String(slot.contract_id), index: Number(slot.chain_index) };
}

/** Hace el vale y devuelve lo que va en su QR, o null si no se puede dar. Uno nuevo anula al anterior de esa persona, si no lo confirmó. */
export async function issueVoucher(eventId: string, passId: string, benefitId: string, standId?: string): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    const slot = await assignment(tx, eventId, passId, benefitId, standId ?? null);
    if (!slot) return null;
    const token = randomBytes(32).toString("base64url");
    const saved = await tx.run(
      `INSERT INTO vouchers (token_hash, event_id, pass_id, benefit_id, stand_id, ticket_type_id, contract_id, chain_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (benefit_id, pass_id) DO UPDATE SET token_hash = excluded.token_hash, stand_id = excluded.stand_id,
         ticket_type_id = excluded.ticket_type_id, contract_id = excluded.contract_id, chain_index = excluded.chain_index
       WHERE vouchers.claimed_at IS NULL`,
      [digest(token), eventId, passId, benefitId, standId ?? null, slot.type, slot.contract, slot.index]);
    return saved === 1 ? token : null;
  });
}

/** Confirma el vale: el premio pasa a la credencial, sin retirarlo todavía. Devuelve cómo se llama, o null si ese vale ya no sirve. */
export async function claimVoucher(token: string): Promise<string | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const hash = digest(token);
  return getDb().transaction(async (tx) => {
    const v = await tx.one("SELECT * FROM vouchers WHERE token_hash = ? AND claimed_at IS NULL", [hash]);
    if (!v) return null;
    const pass = String(v.pass_id), benefit = String(v.benefit_id);
    const slot = await assignment(tx, String(v.event_id), pass, benefit, v.stand_id === null ? null : String(v.stand_id));
    if (!slot || slot.type !== v.ticket_type_id || slot.contract !== v.contract_id || slot.index !== v.chain_index) return null;
    if (!await tx.run("UPDATE vouchers SET claimed_at = ? WHERE token_hash = ? AND claimed_at IS NULL", [new Date().toISOString(), hash])) return null;
    await new SqlRepo(tx).grantBenefit(pass, benefit, "manual");
    return slot.benefit;
  });
}
