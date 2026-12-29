// POST /api/organizador/entrar: el ingreso a Rumbo con la cuenta propia (Pollar), el mismo para quien organiza y para
// quien asiste. Cuerpo:
// { wallet: { provider, publicKey, challengeId, signature }, name?, lang?, noContar? }, la misma prueba que lleva la inscripción
// con cuenta propia (el desafío de /api/cuenta/desafio, firmado según SEP-53). Contesta 200 con la cookie de la
// sesión, 400 { error: "malformed" } si no trae una prueba, 401 { error: "wallet" } si la prueba no vale, 403 si el pedido viene de otro sitio (un formulario ajeno
// que entra con la cuenta de otro y deja esa sesión en este navegador), 429 si esa IP falló o entró demasiadas
// veces, y 503 si este servidor no tiene prendido el ingreso con Pollar (entonces el panel se abre con la clave).
// Si en el navegador había una sesión de otra cuenta, se cierra, y con ella las claves de los paneles que recordaba: quien
// entra después no hereda los paneles de quien estaba antes.
import { NextResponse, type NextRequest } from "next/server";
import { ignoreCounts } from "@/server/contar.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { isProofShaped, readWalletProof } from "@/server/cuenta-propia.ts";
import { clientKey, organizerLoginAttempts, organizerSessionAttempts } from "@/server/limites.ts";
import { ORGANIZER_COOKIE, loginOrganizer, logoutOrganizer, organizerFromRequest, setOrganizerCookie } from "@/server/organizador.ts";
import { clearPanelCookies } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!pollarEnabled()) return NextResponse.json({ error: "pollar_off" }, { status: 503 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "invalid_json" }, { status: 400 });

  // Lo que no trae una prueba no es un intento de entrar: no gasta el freno, que en un evento comparte todo el wifi.
  const proof = readWalletProof(body.wallet);
  if (!isProofShaped(proof)) return NextResponse.json({ error: "malformed" }, { status: 400 });

  const attempts = organizerLoginAttempts();
  const requester = clientKey(request.headers);
  if ((await attempts.blockedFor(requester)) > 0) return NextResponse.json({ error: "too_many" }, { status: 429 });
  // Las que salen bien tienen su propio tope: cada llave que firma es una cuenta nueva. Se mira antes y se anota
  // después, para que las que fallan (que ya cuentan aparte) no le gasten el lugar a la gente del mismo wifi.
  const sessions = organizerSessionAttempts();
  if ((await sessions.blockedFor(requester)) > 0) return NextResponse.json({ error: "too_many" }, { status: 429 });

  // El nombre llega como lo mande el navegador: loginOrganizer lo limpia (y lo descarta si es un correo).
  const repo = getRepo();
  const result = await loginOrganizer(repo, proof, body.name, Date.now(), !body.noContar && !ignoreCounts(request.headers));
  if (!result.ok) {
    await attempts.note(requester);
    return NextResponse.json({ error: "wallet" }, { status: 401 });
  }
  await sessions.note(requester);
  const response = NextResponse.json({ ok: true, organizer: { id: result.organizer.id, name: result.organizer.name } });
  const before = await organizerFromRequest(request, repo);
  if (before && before.id !== result.organizer.id) {
    await logoutOrganizer(repo, request.cookies.get(ORGANIZER_COOKIE)?.value);
    clearPanelCookies(response, request);
  }
  setOrganizerCookie(response, request, result.token);
  return response;
}
