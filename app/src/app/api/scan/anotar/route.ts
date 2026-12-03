// POST /api/scan/anotar: la puerta avisa una entrada apenas la da por buena, sin esperar la respuesta. Cuerpo:
// { token, item } (o code en vez de token, con el freno de códigos, como el sync). El servidor hace las mismas
// comprobaciones que el sync y escribe solo la fila del espejo, sin ir a la cadena: así la mesa ya la ve como
// entrada. El sync de siempre la lleva al contrato después, con el mismo clientId, y deja una sola fila.
import type { NoteResult } from "@/lib/escaner-api.ts";
import { authorizeScanRequest, noteScanItem, parseScanItems, stationOf } from "@/server/escaner.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const repo = getRepo();
  const auth = await authorizeScanRequest(repo, request);
  if (!auth.ok) return auth.response;
  const item = auth.body.item;
  const items = item && typeof item === "object" && !Array.isArray(item) ? parseScanItems([item]) : null;
  if (!items) return Response.json({ error: "bad_item" }, { status: 400 });
  const response: NoteResult = await noteScanItem(repo, auth.access.event, stationOf(auth.access), items[0]);
  return Response.json(response);
}
