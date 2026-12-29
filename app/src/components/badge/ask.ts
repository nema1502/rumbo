// Lo que la credencial le pide al servidor por la insignia: que se la dé, que la lleve a una billetera o que la borre.
import type { BadgeAnswer, BadgeView } from "@/lib/insignia.ts";

/** "off": acá no hay insignia para esta credencial. `again`: se vuelve a pedir, en milisegundos. */
export type Asked = { state: "ready"; badge: BadgeView } | { state: "again"; again: number } | { state: "off" } | { state: "missing" };

/** La red todavía no anotó la entrada: son segundos. Si no contestó, un rato más. */
const [SOON_MS, LATER_MS] = [3_000, 5_000];

const send = (passId: string, step: string, body: object): Promise<Response> =>
  fetch(`/api/pase/${encodeURIComponent(passId)}/insignia${step}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export async function askBadge(passId: string, k: string): Promise<Asked> {
  try {
    const response = await send(passId, "", { k });
    if (response.ok) {
      const answer = (await response.json()) as BadgeAnswer;
      return answer.state === "ready" ? answer : { state: "again", again: SOON_MS };
    }
    if (response.status === 404) return { state: "missing" };
    if (response.status === 429) return { state: "again", again: Number(response.headers.get("Retry-After") ?? 0) * 1000 || LATER_MS };
    return response.status >= 500 ? { state: "again", again: LATER_MS } : { state: "off" };
  } catch {
    return { state: "again", again: LATER_MS };
  }
}

export async function burnBadge(passId: string, k: string): Promise<boolean> {
  try {
    const response = await send(passId, "/borrar", { k, confirm: true });
    return response.status === 200 && (await response.json()).ok === true;
  } catch {
    return false;
  }
}

/** "moved": ya se la había llevado, con otro celular o en un intento que pareció cortarse. */
export type Moved = { ok: true; badge: BadgeView } | { ok: false; error: "wallet" | "moved" | "network" };

export async function moveBadge(passId: string, k: string, wallet: string): Promise<Moved> {
  try {
    const response = await send(passId, "/billetera", { k, wallet });
    if (response.ok) return { ok: true, badge: ((await response.json()) as { badge: BadgeView }).badge };
    const error = { 400: "wallet", 409: "moved" }[response.status];
    return { ok: false, error: (error as "wallet" | "moved" | undefined) ?? "network" };
  } catch {
    return { ok: false, error: "network" };
  }
}
