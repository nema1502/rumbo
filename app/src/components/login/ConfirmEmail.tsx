"use client";
// Confirmar que un correo es tuyo: la isla de noche con la puerta cerrada, y un solo botón. Al tocarlo la puerta se abre y sale el
// enlace a la credencial. La ficha viaja después del # y no llega al servidor hasta ese toque: los programas que abren los enlaces de
// un correo para revisarlos no confirman nada.
import { useActionState, useEffect, useRef, useState } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { tick } from "@/components/scene/camera.ts";
import { Scene } from "@/components/scene/Scene.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { LoginIsland } from "./LoginIsland.tsx";
import "./login.css";

/** "gone": la ficha venció, ya se usó o no vino. "failed": no se llegó a preguntar, y se puede probar otra vez. */
type Step = "ask" | "failed" | "done" | "gone";

/** Reemplaza a la ficha en la dirección: al recargar, o al cambiar de idioma, se sigue viendo que salió bien. */
const DONE = "#listo";

async function confirmEmail(showEvent: (name: string) => void): Promise<Step> {
  try {
    const response = await fetch("/api/confirmar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: location.hash.slice(1) }),
    });
    if (!response.ok) return response.status === 400 ? "gone" : "failed";
    if (response.headers.get("content-type")?.includes("application/json")) {
      const data = await response.json();
      if (typeof data?.eventName === "string") showEvent(data.eventName);
    }
    history.replaceState(null, "", DONE);
    return "done";
  } catch {
    return "failed";
  }
}

export function ConfirmEmail() {
  const t = useT();
  const [step, setStep] = useState<Step>("ask");
  const [eventName, setEventName] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const [, confirm, isBusy] = useActionState(async () => {
    tick();
    setStep(await confirmEmail(setEventName));
  }, undefined);

  useEffect(() => {
    if (location.hash === DONE) setStep("done");
    else if (location.hash === "") setStep("gone");
  }, []);
  // El botón ya no está: el foco pasa a lo que dice qué pasó.
  useEffect(() => {
    if (step === "done") title.current?.focus({ preventScroll: true });
  }, [step]);

  if (step === "gone") {
    return (
      <LostScene
        title={t("evento.confirmar.noSirve")}
        line={t("evento.confirmar.noSirveLinea")}
        action={
          <BotonEnlace href="/eventos" grande>
            {t("cuenta.sin.eventos")}
          </BotonEnlace>
        }
      />
    );
  }

  if (step === "done") {
    return (
      <Scene className="login login-at-confirmed" tone="night" look={RUMBO_LOOK} isle={<LoginIsland isOpen />} menu>
        <div className="login-step llegan" data-step="confirmed" key="confirmed">
          <div className="login-head">
            <h1 className="login-title a-la-vista" tabIndex={-1} ref={title}>
              {t("evento.confirmar.listo")}
            </h1>
            {eventName && <p className="login-line">{t("evento.confirmar.evento", { evento: eventName })}</p>}
            <Why title={t("evento.confirmar.noLlega")}>
              <p>{t("evento.confirmar.noLlegaTexto")}</p>
            </Why>
          </div>
        </div>
      </Scene>
    );
  }

  const hasFailed = step === "failed" && !isBusy;
  return (
    <Scene
      className="login login-at-confirm"
      tone="night"
      look={RUMBO_LOOK}
      isle={<LoginIsland isOpen={false} isSearching={isBusy} />}
      action={
        <>
          {hasFailed && (
            <p className="login-problem" role="alert">
              {t("evento.confirmar.sinRespuesta")}
            </p>
          )}
          <form action={confirm}>
            <Boton type="submit" grande disabled={isBusy} aria-busy={isBusy || undefined}>
              {t("evento.confirmar.boton")}
            </Boton>
          </form>
        </>
      }
      menu
    >
      <div className="login-step" key="confirm">
        <h1 className="login-title">{t("evento.confirmar.pregunta")}</h1>
        {!hasFailed && <p className="login-line">{t("evento.confirmar.para")}</p>}
      </div>
    </Scene>
  );
}
