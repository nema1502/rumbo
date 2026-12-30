// POST /api/evento/<slug>/inscripcion/pollar: la inscripción con la cuenta de Solana que Pollar le dio a la persona
// (solo en la edición de Solana, con Pollar configurado). Cuerpo: { ticketTypeId, address, name?, lang?,
// contactConsent?, diet?, turnstileToken? }. El servidor comprueba con Pollar de quién es la cuenta, toma el correo de ahí e inscribe
// esa cuenta (la firma el servidor). Contesta 201 { status: "created", passId, url, number, txHash } o
// 200 { status: "existing" } (el enlace va de nuevo a su correo). Sin Pollar en Solana contesta 404.
import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LANG, isLang } from "@/i18n/index.ts";
import { clientKey } from "@/server/limites.ts";
import { RegistrationNotFound } from "@/server/evento/inscripcion.ts";
import { describeForLog, withoutEmails } from "@/server/log.ts";
import { registerWithPollarSolana, solanaPollarEnabled, type PollarSolanaFailure, type PollarSolanaResult } from "@/server/solana/pollar.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Params = Promise<{ slug: string }>;

const FAILURE_STATUS: Record<PollarSolanaFailure, number> = {
  disabled: 404,
  list_only: 403,
  turnstile: 403,
  turnstile_limit: 429,
  paid_unsupported: 409,
  too_many: 429,
  invalid_address: 400,
  not_pollar_account: 403,
  invalid_fields: 400,
  sold_out: 409,
  ticket_mismatch: 409,
  network: 502,
};

export async function POST(request: NextRequest, { params }: { params: Params }) {
  if (!solanaPollarEnabled()) return NextResponse.json({ error: "disabled" }, { status: 404 });
  const { slug } = await params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const ticketTypeId = text(body.ticketTypeId);
  const address = text(body.address);
  if (!ticketTypeId || !address) return NextResponse.json({ error: "invalid_fields" }, { status: 400 });

  let result: PollarSolanaResult;
  try {
    result = await registerWithPollarSolana({
      slug,
      ticketTypeId,
      turnstileToken: body.turnstileToken,
      address,
      name: text(body.name),
      lang: isLang(body.lang) ? body.lang : DEFAULT_LANG,
      origin: request.nextUrl.origin,
      clientKey: clientKey(request.headers),
      contactConsent: body.contactConsent === true,
      diet: text(body.diet),
    });
  } catch (error) {
    if (error instanceof RegistrationNotFound) return NextResponse.json({ error: "not_found", what: error.what }, { status: 404 });
    console.error(`[inscripcion-pollar] ${describeForLog(error)}`);
    return NextResponse.json({ error: "network" }, { status: 502 });
  }
  switch (result.kind) {
    case "failed":
      if (result.reason === "network") console.warn(`[inscripcion-pollar] ${withoutEmails(result.detail)}`);
      return NextResponse.json({ error: result.reason }, { status: FAILURE_STATUS[result.reason] });
    case "existing":
      return NextResponse.json({ status: "existing" });
    case "created":
      return NextResponse.json({ status: "created", passId: result.pass.id, url: result.url, number: result.chainNumber, txHash: result.txHash }, { status: 201 });
  }
}
