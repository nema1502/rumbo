// Recuperación operativa local; no se expone en /api ni acepta lecturas del cliente.
import { networkChain, syncPersistedScan, type ScanChain } from "./escaner.ts";
import type { Repo } from "./repo.ts";

/** Una pasada: primero entradas y después canjes, cada grupo por hora, de a uno. */
export async function replayPending(repo: Repo, slug: string, chain: ScanChain = networkChain) {
  const event = await repo.getEventBySlug(slug);
  if (!event) return null;
  const pending = [
    ...(await repo.listCheckIns(event.id)).map((row) => ({ row, action: "checkin" as const })),
    ...(await repo.listRedemptions(event.id)).map((row) => ({ row, action: "redeem" as const })),
  ].filter(({ row }) => !row.synced && !row.duplicate);
  const results = [];
  for (const { row, action } of pending) {
    const result = await syncPersistedScan(repo, event, row, action, chain);
    results.push({ id: row.id, clientId: row.clientId, action, status: result.status, txHash: result.txHash, error: result.error });
  }
  return { eventId: event.id, event: event.slug, results };
}
