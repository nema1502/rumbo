// Cuántos quedan de un premio con tope. Es una sola cuenta para quienes lo dan a mano: el vale de una persona (server/vales.ts) y el equipo que
// ganó (equipo.ts). El panel la hace con las credenciales que ya leyó, y tests/vales-panel.test.mjs mira que den lo mismo.
import type { Db } from "../base/index.ts";

/**
 * Los que ya son de alguien, para una consulta sobre `benefits b`: los haya retirado o no. El de una credencial dada de baja vuelve, salvo que
 * ya lo haya retirado.
 */
export const PRIZES_TAKEN = `(SELECT COUNT(*) FROM pass_benefits pb JOIN passes p ON p.id = pb.pass_id
  WHERE pb.benefit_id = b.id AND (p.revoked_at IS NULL OR EXISTS (
    SELECT 1 FROM redemptions r WHERE r.pass_id = pb.pass_id AND r.benefit_id = pb.benefit_id AND r.duplicate = FALSE)))`;

/** Cuántos quedan para dar. Null si no tiene tope. */
export async function prizesLeft(db: Db, benefitId: string): Promise<number | null> {
  const row = await db.one(`SELECT b.stock, ${PRIZES_TAKEN} AS taken FROM benefits b WHERE b.id = ?`, [benefitId]);
  return row?.stock == null ? null : Math.max(0, Number(row.stock) - Number(row.taken));
}
