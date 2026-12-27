// Qué se ve al abrir una invitación a organizar (panel/Invitacion.tsx), según lo que contestó el servidor. Una cosa por vez.
import type { InviteView } from "@/server/coorganizar.ts";

/** Lo que contesta /api/organizador/invitacion/estado. */
export type InviteAnswer = InviteView & { signedIn: boolean };

export type InviteStep =
  | { kind: "looking" }
  /** No se pudo preguntar. */
  | { kind: "failed" }
  | { kind: "gone"; state: InviteAnswer["state"] }
  | { kind: "noAccounts" }
  /** Ya es del equipo, o el evento es suyo. */
  | { kind: "inside"; event: string; path: string; isOwner: boolean }
  /** La invitación vale: primero entrar, y con la sesión abierta, sumarse. `from`: quien invita, si dijo su nombre. */
  | { kind: "signIn"; event: string; from: string | null; pollarKey: string }
  | { kind: "open"; event: string; from: string | null };

/** `pollarKey` es null donde no hay cuentas. */
export function inviteStep(answer: InviteAnswer | null, { hasFailed, pollarKey }: { hasFailed: boolean; pollarKey: string | null }): InviteStep {
  if (!answer) return { kind: hasFailed ? "failed" : "looking" };
  const { state, eventName, ownerName, role, panelPath, signedIn } = answer;
  // Va antes que todo: quien ya está en el equipo pasa a su panel aunque la invitación se haya usado.
  if (role && panelPath && eventName) return { kind: "inside", event: eventName, path: panelPath, isOwner: role === "owner" };
  if (state !== "open" || !eventName) return { kind: "gone", state };
  if (signedIn) return { kind: "open", event: eventName, from: ownerName };
  return pollarKey ? { kind: "signIn", event: eventName, from: ownerName, pollarKey } : { kind: "noAccounts" };
}
