// El enlace personal de alguien, para quien organiza. Se pide recién al tocar: lleva la clave que abre su credencial, y el panel no trae
// las de toda la lista.
import { postJson } from "@/lib/http.ts";

const TIMEOUT_MS = 15_000;

/** Falla si el servidor no lo dio. Con la sesión vencida, además avisa. */
export async function requestPersonLink(slug: string, passId: string, onExpired: () => void): Promise<string> {
  const { status, data } = await postJson<{ url?: string }>(`/api/admin/${slug}/enlace`, { passId }, TIMEOUT_MS);
  if (status === 401) onExpired();
  if (status !== 200 || !data?.url) throw new Error(String(status));
  return data.url;
}
