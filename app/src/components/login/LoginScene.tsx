"use client";
// El ingreso: una isla de noche con la puerta cerrada, y vos afuera. Cada paso es una cosa sola y te acerca un poco más. Lo usan
// /entrar, /admin y las invitaciones a un equipo, por EntrarOrganizador.
import { useEffect, useRef } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { LoginIsland } from "./LoginIsland.tsx";
import { LOGIN_STEPS, type LoginStepProps } from "./LoginSteps.tsx";
import type { LoginStep } from "./step.ts";
import "./login.css";

interface LoginSceneProps extends LoginStepProps {
  step: LoginStep;
  /** Ya se abrió la sesión: la puerta se abre mientras llega la página. */
  isOpen: boolean;
}

export function LoginScene({ step, isOpen, ...rest }: LoginSceneProps) {
  const words = useRef<HTMLDivElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    // Donde hay un campo, el foco ya está ahí: con él se abre el teclado.
    if (!words.current?.contains(document.activeElement)) words.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [step]);

  const Step = LOGIN_STEPS[step];
  const isFirst = step === "inside" || step === "welcome";
  const isSearching = !isOpen && (rest.isBusy || step === "google" || step === "opening");
  return (
    <Scene className={isFirst ? "login" : `login login-at-${step}`} tone="night" look={RUMBO_LOOK} isle={<LoginIsland isOpen={isOpen} isSearching={isSearching} guest={rest.name || rest.email} />} menu>
      <div className="login-step llegan" key={step} data-step={step} ref={words}>
        <Step {...rest} />
      </div>
    </Scene>
  );
}
