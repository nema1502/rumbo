// Abrir un puesto: con el código que le dio quien organiza, el escáner recibe su puesto, la llave
// para verificar credenciales sin red, los pases con lo que traen y lo que ya se usó, y la ficha de sesión con
// la que sincroniza desde ahí (sync, buscar y agregar la reciben en vez del código: así el freno de códigos
// equivocados es solo de esta ruta). Con una sesión que todavía vale también abre, y da una ficha nueva.
// En un evento con la puerta de dos firmas, el celular de la Puerta manda además la llave con que firma (scannerKey).
import { authorizeScanRequest, buildSnapshot, noteScanner, openScanSession, rememberMesaSnapshot } from "@/server/escaner.ts";
import { countAfterReply } from "@/server/presencia/despues.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
// Contestar tarda poco. Lo que queda después es contar a la gente que esperaba, que habla con la red de prueba.
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  const repo = getRepo();
  const auth = await authorizeScanRequest(repo, request);
  if (!auth.ok) return auth.response;
  const counts = await noteScanner(auth, request.headers);
  const [snapshot, session] = await Promise.all([buildSnapshot(repo, auth.access, auth.body.scannerKey), openScanSession(auth)]);
  await rememberMesaSnapshot(auth.access, snapshot, session.token, Date.parse(session.expiresAt));
  if (counts && snapshot.gate) countAfterReply(auth.access.event.id);
  return Response.json({ ...snapshot, session });
}
