// Los stands del evento, para quien organiza (pide la clave de organizador):
//   GET  /api/admin/<evento>/stands     cada stand con su código y sus números, la meta, el resumen de la ruta y lo que se proyecta
//   POST /api/admin/<evento>/stands     { action: "create", name, logoUrl?, benefitId? }
//                                       { action: "update", standId, name?, logoUrl?, benefitId? }
//                                       { action: "delete", standId }
//                                       { action: "regenerate", standId }   un código de puesto nuevo; el viejo deja de abrir
//                                       { action: "goal", target, prizeName? }
//                                       { action: "hide", passId }          saca a esa persona de la pantalla en vivo
// Crear, cambiar o borrar un stand y pedir su código nuevo quedan anotados con quién lo hizo (recordPanelAction).
// Cada acción devuelve el estado nuevo. Los datos que no sirven vuelven como 400 con un código estable.
import { NextResponse, type NextRequest } from "next/server";
import { ensureStationCodes, recordPanelAction } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import type { EventActionKind } from "@/server/repo.ts";
import {
  StandsError,
  createStand,
  deleteStand,
  getAdminStands,
  getStand,
  grantRoutePrizes,
  hideFromScreen,
  regenerateStandCode,
  setRouteGoal,
  updateStand,
} from "@/server/stands.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  return NextResponse.json(await getAdminStands(auth.event), { headers: NO_STORE });
}

export async function POST(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const event = auth.event;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  // Un cuerpo que es JSON pero no es un objeto ("null", una lista) tampoco sirve.
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  // Un stand de otro evento no se toca con la clave de este.
  const standId = typeof body.standId === "string" ? body.standId : "";
  const own = async () => (await getStand(standId))?.eventId === event.id;

  let done: EventActionKind | null = null;
  try {
    switch (body.action) {
      case "create":
        await createStand(event, { name: body.name, logoUrl: body.logoUrl, benefitId: body.benefitId });
        done = "stand_created";
        await ensureStationCodes(event);
        break;
      case "update":
        if (!(await own())) return NextResponse.json({ error: "not_found" }, { status: 404 });
        await updateStand(standId, { name: body.name, logoUrl: body.logoUrl, benefitId: body.benefitId });
        done = "stand_changed";
        break;
      case "delete":
        if (!(await own())) return NextResponse.json({ error: "not_found" }, { status: 404 });
        await deleteStand(standId);
        done = "stand_deleted";
        // Con un stand menos la meta efectiva puede bajar: quien ya la cumple recibe el premio.
        await grantRoutePrizes(event.id);
        break;
      case "regenerate":
        if (!(await own())) return NextResponse.json({ error: "not_found" }, { status: 404 });
        await regenerateStandCode(event, standId);
        done = "station_code";
        break;
      case "goal":
        await setRouteGoal(event, { target: body.target, prizeName: body.prizeName });
        break;
      case "hide":
        if (typeof body.passId !== "string") return NextResponse.json({ error: "bad_request" }, { status: 400 });
        await hideFromScreen(event, body.passId.toUpperCase());
        break;
      default:
        return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof StandsError) return NextResponse.json({ error: error.code }, { status: error.code === "not_found" ? 404 : 400 });
    throw error;
  } finally {
    // Lo que ya se hizo se anota aunque lo que sigue (crear el código o dar los premios) falle.
    if (done) await recordPanelAction(event, auth, done);
  }
  return NextResponse.json(await getAdminStands(event), { headers: NO_STORE });
}
