import type { NextRequest } from "next/server";
import { recoveryPost } from "@/server/recovery/http.ts";

export async function POST(request: NextRequest) {
  return recoveryPost(request, "request");
}
