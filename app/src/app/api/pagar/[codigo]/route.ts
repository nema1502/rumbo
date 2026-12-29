// La cuenta que muestra un stand, para los dos celulares.
//   GET  ?desde=<fase>    en qué fase está: { phase, expiresAt, paidAt }. Con `desde`, espera a que cambie, unos segundos: el
//                         celular del stand no pregunta sin parar. No dice cuánto es ni quién la paga.
//   POST { action: "look", proofs: [{ passId, signature }] }   qué credencial de ese celular vale acá, cuánto tiene y, si
//                         ya la pagó ella, su comprobante
//        { action: "pay", proof }       la paga. Repetirlo no cobra dos veces: { receipt }
//        { action: "decline", proof }   dice que no, y el QR queda para otra persona
//   Errores: 404 not_found   403 no_pass   409 taken, expired, cancelled   202 pending: salió y falta que se confirme
//            502 network, no_usdc: no se cobró nada   429 blocked   400 bad_request
import { NextResponse, type NextRequest } from "next/server";
import type { PassProof } from "@/lib/cobros/firma.ts";
import { parseChargeCode, type ChargePhase } from "@/lib/cobros/reglas.ts";
import { chargesEnabled } from "@/server/cobros/caja.ts";
import { declineCharge, lookAtCharge, payCharge, waitForChange, type PayError } from "@/server/cobros/pagar.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ codigo: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
/** Menos que lo que aguanta callada una conexión de celular. */
const WAIT_MS = 20_000;
const PHASES: ReadonlySet<string> = new Set<ChargePhase>(["open", "seen", "paying"]);
const STATUS: Record<PayError, number> = { not_found: 404, no_pass: 403, taken: 409, expired: 409, cancelled: 409, pending: 202, network: 502, no_usdc: 502, blocked: 429 };

const answer = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: NO_STORE });
const missing = () => answer({ error: "not_found" }, 404);

const isProof = (value: unknown): value is PassProof => {
  const proof = value as Partial<PassProof> | null;
  return typeof proof === "object" && typeof proof?.passId === "string" && typeof proof.signature === "string" && proof.signature.length < 200;
};

export async function GET(request: NextRequest, { params }: Context) {
  const code = (await chargesEnabled()) ? parseChargeCode((await params).codigo) : null;
  if (!code) return missing();
  const from = request.nextUrl.searchParams.get("desde") ?? "";
  const waits = PHASES.has(from);
  const now = await waitForChange(code, waits ? (from as ChargePhase) : null, waits ? WAIT_MS : 0, request.signal);
  return now ? answer(now) : missing();
}

export async function POST(request: NextRequest, { params }: Context) {
  const code = (await chargesEnabled()) ? parseChargeCode((await params).codigo) : null;
  if (!code) return missing();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.action === "look" && Array.isArray(body.proofs)) {
    const look = await lookAtCharge(code, body.proofs.filter(isProof));
    return look ? answer(look) : missing();
  }
  if (body?.action === "decline" && isProof(body.proof)) {
    await declineCharge(code, body.proof);
    return answer({ ok: true });
  }
  if (body?.action === "pay" && isProof(body.proof)) {
    const result = await payCharge(code, body.proof);
    return result.ok ? answer({ receipt: result.receipt }) : answer({ error: result.error }, STATUS[result.error]);
  }
  return answer({ error: "bad_request" }, 400);
}
