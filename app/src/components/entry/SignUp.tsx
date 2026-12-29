"use client";
// Inscribirse a un evento de verdad: las preguntas (SignUpScene.tsx), la espera (WaitingScene.tsx) y, si ya tenía su credencial, la
// puerta para volver a ella (AlreadyIn.tsx). Hay dos formas, y las dos preguntan igual:
//   sin cuenta (GuestSignUp.tsx): contesta, y el servidor le guarda una de prueba;
//   con la propia (AccountSignUp.tsx), si Pollar está prendido: entra primero, su nombre y su correo ya vienen escritos, y la
//   credencial queda en su cuenta.
import type { ReactNode } from "react";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import type { SceneTone } from "@/components/scene/Scene.tsx";
import type { WorldLook } from "@/world/types.ts";
import { AccountSignUp } from "./AccountSignUp.tsx";
import { GuestSignUp } from "./GuestSignUp.tsx";
import type { OpenSession } from "./useWalletSignUp.ts";

export interface SignUpProps {
  siteKey: string | null;
  mailEnabled: boolean;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  slug: string;
  tone: SceneTone;
  look: WorldLook;
  event: string;
  /** La isla con su gente, y la misma dormida, para la espera. */
  isle: ReactNode;
  asleep: ReactNode;
  /** Su nombre va solo si el evento tiene más de una; el monto, ya escrito, o null si es gratis. */
  ticket: { id: string; name: string | null; amount: string | null };
  /** El evento da de comer: se pregunta qué no come. */
  hasFood: boolean;
  community: string;
}

interface WithAccounts extends SignUpProps {
  /** La clave publicable de Pollar, si está prendido: entonces se puede entrar con la cuenta propia. */
  pollarKey: string | null;
  session: OpenSession | null;
  /** Con Pollar prendido, si esta entrada se puede sacar también sin cuenta. */
  allowsGuest: boolean;
}

export function SignUp({ pollarKey, session, allowsGuest, ...signUp }: WithAccounts) {
  if (!pollarKey) return <GuestSignUp {...signUp} />;
  return <AccountSignUp {...signUp} pollarKey={pollarKey} session={session} allowsGuest={allowsGuest} />;
}
