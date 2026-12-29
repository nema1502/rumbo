import type { NextRequest } from "next/server";
import { z } from "zod";
import { issueVoucher } from "@/server/vales.ts";
import { id, voucherBody, voucherResponse } from "@/server/vales-http.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";

const schema = z.object({ passId: id, benefitId: id }).strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await authorizePanelRequest(request, (await params).slug);
  if (auth.response) return auth.response;
  const body = schema.safeParse(await voucherBody(request));
  if (!body.success) return voucherResponse(400);
  const token = await issueVoucher(auth.event.id, body.data.passId, body.data.benefitId);
  return token ? voucherResponse(200, { token }) : voucherResponse(409);
}
