// En qué paso va quien está entrando. El ingreso son varias cosas seguidas (Google o el correo, el código, decir que la cuenta es
// suya, abrir la sesión) y en la pantalla se ve una sola a la vez. Acá se decide cuál. Lo que hace cada botón está en
// useIngresoPollar y en EntrarOrganizador.
import type { AuthState } from "@pollar/core";

export type LoginStep =
  /** Ya hay una sesión abierta en este navegador. */
  | "inside"
  /** Los dos botones: Google, o el correo. */
  | "welcome"
  /** Google se abrió en otra pestaña. */
  | "google"
  /** Se escribe el correo, y después el código que llegó. */
  | "email"
  | "code"
  /** Pollar ya dio la cuenta: falta decir que es esa. */
  | "account"
  /** Y dar el permiso para probarlo. */
  | "consent"
  /** Rumbo revisa la prueba y abre la sesión. */
  | "opening";

export interface LoginSituation {
  /** Hay una sesión, y no pidió entrar con otra cuenta. */
  isInside: boolean;
  auth: AuthState["step"];
  /** Pollar ya dio la cuenta de quien entró. */
  hasAccount: boolean;
  wantsEmail: boolean;
  asksCode: boolean;
  /** Pollar espera un sí para probar que la cuenta es suya. */
  asksConsent: boolean;
  /** Ya dijo que sí, y se está abriendo la sesión. */
  isOpening: boolean;
}

export function loginStep({ isInside, auth, hasAccount, wantsEmail, asksCode, asksConsent, isOpening }: LoginSituation): LoginStep {
  if (isInside) return "inside";
  if (asksConsent) return "consent";
  if (isOpening) return "opening";
  if (hasAccount) return "account";
  // Pollar ya dijo que sí, y todavía no mandó la cuenta.
  if (auth === "authenticating" || auth === "authenticated") return "opening";
  if (asksCode) return "code";
  if (auth === "opening_oauth") return "google";
  return wantsEmail ? "email" : "welcome";
}
