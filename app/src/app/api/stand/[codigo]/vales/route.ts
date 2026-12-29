import type { NextRequest } from "next/server";
import { z } from "zod";
import { issueVoucher } from "@/server/vales.ts";
import { id, voucherBody, voucherResponse } from "@/server/vales-http.ts";
import { authorizeStandCode, getStand } from "@/server/stands.ts";

const schema = z.object({ passId: id }).strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const auth = await authorizeStandCode((await params).codigo, request.headers);
  if (!auth.ok) return voucherResponse(auth.reason === "blocked" ? 429 : 401);
  const stand = await getStand(auth.stand.id);
  if (!stand?.benefitId) return voucherResponse(409);
  const body = schema.safeParse(await voucherBody(request));
  if (!body.success) return voucherResponse(400);
  const token = await issueVoucher(stand.eventId, body.data.passId.toUpperCase(), stand.benefitId, stand.id);
  return token ? voucherResponse(200, { token }) : voucherResponse(409);
}
