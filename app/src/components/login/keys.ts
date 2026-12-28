import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

const webauthn = { startAuthentication, startRegistration };
type KeyRequest = { action: "login" | "signup" | "link" | "cancel" } | { action: "replace"; recovery: string };

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    redirect: "error",
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("request failed");
  return response.json();
}

export async function submitKey(body: KeyRequest, browser = webauthn) {
  const { options } = await post("/api/passkeys/options", body);
  const response = body.action === "login" || body.action === "cancel"
    ? await browser.startAuthentication({ optionsJSON: options })
    : await browser.startRegistration({ optionsJSON: options });
  const result = await post("/api/passkeys/finish", { ...body, response });
  if (result.ok !== true) throw new Error("passkey rejected");
}

export async function emailAction(action: "bind" | "request" | "confirm", value: string) {
  const result = await post(`/api/recovery/${action}`, action === "confirm" ? { token: value } : { email: value });
  if (result.ok !== true) throw new Error("email rejected");
}

export function recoveryLink(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  if (params.size !== 1) return null;
  for (const action of ["confirm", "start"] as const) {
    const token = params.get(action);
    if (token) return { action, token };
  }
  return null;
}

// Sólo el permiso de reemplazo sobrevive al cierre de la pestaña. No es una sesión.
const STORAGE = "rumbo.recovery";
export interface Pending { recovery: string; readyAt: number }
function pendingFrom(data: Partial<Pending> | null): Pending | null {
  return typeof data?.recovery === "string" && data.recovery && typeof data.readyAt === "number" && Number.isFinite(data.readyAt)
    ? { recovery: data.recovery, readyAt: data.readyAt } : null;
}

export function readPending(storage: Storage): Pending | null {
  return pendingFrom(JSON.parse(storage.getItem(STORAGE) ?? "null"));
}

export async function startRecovery(token: string, storage: Storage): Promise<Pending> {
  // No gastar el enlace si el navegador no permite guardar el permiso.
  storage.setItem(`${STORAGE}.check`, "1");
  storage.removeItem(`${STORAGE}.check`);
  const result = await post("/api/recovery/start", { token });
  const pending = pendingFrom(result);
  if (!pending || result.ok !== true) throw new Error("recovery rejected");
  storage.setItem(STORAGE, JSON.stringify(pending));
  return pending;
}

export async function replaceKey(pending: Pending, storage: Storage, browser = webauthn) {
  await submitKey({ action: "replace", recovery: pending.recovery }, browser);
  if (readPending(storage)?.recovery === pending.recovery) storage.removeItem(STORAGE);
}
