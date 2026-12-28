import { z } from "zod";
import { getDb } from "./base/index.ts";
import { reportNetwork } from "./explorador.ts";

const utc = z.iso.datetime().refine(value => Date.parse(value) <= Date.now());
const receipt = z.object({
  kind: z.enum(["issue", "check_in", "redeem"]),
  hash: z.string().regex(/^[a-f0-9]{64}$/i),
  ledger: z.number().int().positive().max(0xffffffff),
  createdAt: utc,
  result: z.enum(["success", "failed"]),
});
const evidence = z.object({
  network: z.literal("stellar-testnet"),
  contracts: z.array(z.object({ passes: z.array(z.object({ transactions: z.array(receipt) })) })),
});
export type ArchivedReceipt = Pick<z.infer<typeof receipt>, "ledger" | "createdAt" | "result">;

/** Solo desde una copia propia de evidencia.json. El operador confirma el reinicio, nunca un fallo de consulta. */
export async function saveEvidence(slug: string, input: unknown, confirmedReset?: string): Promise<number> {
  if (reportNetwork() !== "testnet") throw new Error("network");
  const reset = utc.optional().parse(confirmedReset);
  const { contracts } = evidence.parse(input);
  const receipts = contracts.flatMap(c => c.passes.flatMap(p => p.transactions));
  return getDb().transaction(async tx => {
    const event = await tx.one("SELECT id FROM events WHERE slug = ?", [slug]);
    if (!event || !receipts.length) throw new Error("event");
    const id = String(event.id);
    // La copia tiene que corresponder al evento completo, incluso los canjes y las emisiones pendientes.
    const rows = await tx.all(`SELECT tx_hash, 'issue' AS kind FROM passes WHERE event_id = ? AND tx_hash IS NOT NULL
      UNION ALL SELECT tx_hash, 'check_in' FROM checkins WHERE event_id = ? AND tx_hash IS NOT NULL
      UNION ALL SELECT tx_hash, 'redeem' FROM redemptions WHERE event_id = ? AND tx_hash IS NOT NULL`, [id, id, id]);
    const expected = new Set(rows.map(r => `${r.kind}:${r.tx_hash}`));
    for (const r of receipts) {
      if (!expected.delete(`${r.kind}:${r.hash}`)) throw new Error("hash");
      if (reset && Date.parse(r.createdAt) >= Date.parse(reset)) throw new Error("reset");
      // Una segunda carga puede confirmar el reinicio, no cambiar ni desarchivar un recibo.
      const saved = await tx.run(`INSERT INTO stellar_receipts (event_id, tx_hash, kind, ledger, created_at, result, reset_at)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (event_id, tx_hash, kind) DO UPDATE
        SET reset_at = COALESCE(stellar_receipts.reset_at, excluded.reset_at)
        WHERE stellar_receipts.ledger = excluded.ledger AND stellar_receipts.created_at = excluded.created_at
          AND stellar_receipts.result = excluded.result
          AND (stellar_receipts.reset_at IS NULL OR excluded.reset_at IS NULL OR stellar_receipts.reset_at = excluded.reset_at)`,
        [id, r.hash, r.kind, r.ledger, r.createdAt, r.result, reset ?? null]);
      if (!saved) throw new Error("conflict");
    }
    if (expected.size) throw new Error("incomplete");
    return receipts.length;
  });
}

/** En el certificado, solo su entrada. En el panel, un recibo del evento. */
export async function archivedReceipt(eventId: string, checkInHash?: string): Promise<ArchivedReceipt | null> {
  if (reportNetwork() !== "testnet") return null;
  const db = getDb();
  // Postgres puede seguir sin la migración 040. Volver a consultar permite aplicarla sin reiniciar.
  if (db.dialect === "postgres") {
    const table = await db.one("SELECT to_regclass('stellar_receipts') IS NOT NULL AS ready");
    if (table?.ready === false) return null;
  }
  const row = await db.one(`SELECT ledger, created_at, result FROM stellar_receipts
    WHERE event_id = ? AND reset_at IS NOT NULL ${checkInHash ? "AND tx_hash = ? AND kind = 'check_in'" : ""}
    ORDER BY ledger DESC, tx_hash LIMIT 1`, checkInHash ? [eventId, checkInHash] : [eventId]);
  return row ? { ledger: Number(row.ledger), createdAt: String(row.created_at), result: row.result === "success" ? "success" : "failed" } : null;
}
