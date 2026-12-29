import { fromOwnSite } from "./pedido.ts";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

export const id = z.string().min(1).max(128);

export async function voucherBody(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  if (!fromOwnSite(request)) return null;
  return request.json().catch(() => null);
}

export function voucherResponse(status: number, body: object = { ok: false }) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
