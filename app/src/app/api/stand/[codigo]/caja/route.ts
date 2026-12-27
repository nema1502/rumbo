// La caja de un stand, con su código de puesto. Contesta siempre { till } (cobros/caja.ts, Till) o { charge }.
//   GET                                   la mesa, lo vendido hoy y las últimas ventas
//   POST { action: "product", id?, name, cents, tone? }   suma un producto, o cambia ese
//        { action: "remove", id }                  lo saca de la mesa
//        { action: "charge", clientId, lines: [{ id, qty }], looseCents, cents }   arma un cobro: { charge }
//        { action: "cancel", code }                lo anula, si nadie lo está pagando
// Los errores vuelven con un código estable. Nada de acá dice quién compró.
import { NextResponse, type NextRequest } from "next/server";
import { TillError, cancel, chargesEnabled, createCharge, dropProduct, saveProduct, tillOf, type TillErrorCode } from "@/server/cobros/caja.ts";
import { prepareStand } from "@/server/cobros/despues.ts";
import { standOfRequest } from "@/server/cobros/pedido.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Context = { params: Promise<{ codigo: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
const STATUS: Partial<Record<TillErrorCode, number>> = { not_found: 404, closed: 409, full: 409, changed: 409, paying: 409, too_many: 429 };

export async function GET(request: NextRequest, { params }: Context) {
  const auth = await standOfRequest(request, (await params).codigo);
  if (auth.response) return auth.response;
  if (!(await chargesEnabled())) return NextResponse.json({ error: "closed" }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ till: await tillOf(auth.stand, auth.event) }, { headers: NO_STORE });
}

export async function POST(request: NextRequest, { params }: Context) {
  const auth = await standOfRequest(request, (await params).codigo);
  if (auth.response) return auth.response;
  const { stand, event } = auth;
  const body: unknown = await request.json().catch(() => null);
  // Un cuerpo que es JSON pero no es un objeto ("null", una lista) tampoco sirve.
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  const input = body as Record<string, unknown>;
  try {
    if (!(await chargesEnabled())) throw new TillError("closed");
    if (input.action === "charge") {
      const charge = await createCharge(stand, event, input);
      prepareStand(stand.id);
      return NextResponse.json({ charge }, { headers: NO_STORE });
    }
    if (input.action === "product") {
      await saveProduct(stand.id, input);
      prepareStand(stand.id);
    } else if (input.action === "remove") await dropProduct(stand.id, input.id);
    else if (input.action === "cancel") await cancel(stand, input.code);
    else throw new TillError("bad_request");
  } catch (error) {
    if (error instanceof TillError) return NextResponse.json({ error: error.code }, { status: STATUS[error.code] ?? 400, headers: NO_STORE });
    throw error;
  }
  return NextResponse.json({ till: await tillOf(stand, event) }, { headers: NO_STORE });
}
