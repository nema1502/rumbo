import type { NextRequest } from "next/server";
import { handle } from "@/server/passkeys/http.ts";

export function POST(request: NextRequest) {
  return handle(request, "options");
}
