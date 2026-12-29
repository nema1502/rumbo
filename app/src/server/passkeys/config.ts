import { getDb } from "../base/index.ts";
import { getEnv } from "../env.ts";

/** Un solo origen canónico; nunca inferirlo de Host ni de las cabeceras del proxy. */
export function passkeyOrigin(): string | null {
  const raw = getEnv("RUMBO_PASSKEY_ORIGIN");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== raw) return null;
    return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost") ? raw : null;
  } catch {
    return null;
  }
}

export async function hasPasskey(organizerId: string): Promise<boolean> {
  return !!(await getDb().one("SELECT 1 FROM passkey_credentials WHERE organizer_id = ?", [organizerId]));
}
