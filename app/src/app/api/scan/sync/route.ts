// La cola del escáner llega acá cuando hay red: cada entrada y cada canje van al contrato con la
// cuenta de puerta y quedan en el espejo. Devuelve qué pasó con cada uno y, si el escáner la pidió (o
// si es una versión anterior que no sabe pedirla), la foto fresca del evento, para que se entere de lo
// que registraron los otros puestos. También cuántos puede mandar la próxima vez.
import { authorizeScanRequest, buildSnapshot, networkChain, noteScanner, parseScanItems, processScanItems, rememberMesaSnapshot, stationForSync } from "@/server/escaner.ts";
import { countAfterReply } from "@/server/presencia/despues.ts";
import { getRepo } from "@/server/repo.ts";
import { sendingLanes } from "@/server/stellar.ts";
import { SYNC_BATCH_SIZE, type SyncResponse } from "@/lib/escaner-api.ts";

export const dynamic = "force-dynamic";
// Cada registro es una transacción en la red de prueba: un lote tarda. Con Fluid en Vercel el tope por omisión alcanza; se declara igual.
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  const repo = getRepo();
  const auth = await authorizeScanRequest(repo, request, "sync");
  if (!auth.ok) return auth.response;
  const items = parseScanItems(auth.body.items ?? []);
  if (!items) return Response.json({ error: "bad_items" }, { status: 400 });
  if (auth.tableChanged && items.some(item => item.scannerId !== auth.session?.scannerId)) {
    return Response.json({ error: "bad_items" }, { status: 400 });
  }
  const counts = await noteScanner(auth, request.headers, items);
  const station = await stationForSync(auth);
  // Las visitas a un stand no van a la red, y sin registros no hay nada que mandar: no se le pregunta nada al nodo.
  const lanes = items.length > 0 && station.kind !== "stand" ? await sendingLanes() : null;
  const results = await processScanItems(repo, auth.access.event, station, items, networkChain, lanes ?? 1);
  const wantsSnapshot = !auth.tableChanged && auth.body.snapshot !== false;
  const response: SyncResponse = { results, ...(auth.tableChanged ? { tableChanged: true } : {}), ...(lanes ? { batch: Math.max(SYNC_BATCH_SIZE, lanes) } : {}), snapshot: wantsSnapshot ? await buildSnapshot(repo, auth.access, auth.body.scannerKey) : null };
  if (response.snapshot && auth.session) await rememberMesaSnapshot(auth.access, response.snapshot, String(auth.body.token), auth.session.expiresAt);
  // Contar para el auspicio va aparte: quien lee no espera a la red, y que falle no cambia lo que se le contesta.
  if (counts) countAfterReply(auth.access.event.id);
  return Response.json(response);
}
