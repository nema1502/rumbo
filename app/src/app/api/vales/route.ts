import type { NextRequest } from "next/server";
import { z } from "zod";
import { claimVoucher } from "@/server/vales.ts";
import { id, voucherBody, voucherResponse } from "@/server/vales-http.ts";

const schema = z.object({ token: id }).strict();

export async function POST(request: NextRequest) {
  const body = schema.safeParse(await voucherBody(request));
  if (!body.success) return voucherResponse(400);
  const benefit = await claimVoucher(body.data.token);
  return benefit === null ? voucherResponse(409) : voucherResponse(200, { ok: true, benefit });
}
