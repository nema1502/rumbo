"use client";
// El vale de un premio, del lado de quien lo recibe: la isla de noche y un solo botón. Lo que trae el QR viaja después del # y no llega
// al servidor hasta ese toque. El premio va a la credencial que eligió quien organiza, abra quien abra el enlace, y se retira en la mesa.
import { useActionState, useEffect, useRef, useState } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { tick } from "@/components/scene/camera.ts";
import { Scene } from "@/components/scene/Scene.tsx";
import { Boton } from "@/components/ui.tsx";
import { useLang } from "@/i18n/client.tsx";
import { vales } from "@/i18n/vales.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import type { OptionalPlaceId } from "@/world/types.ts";
import "@/components/album/album.css";
import "@/components/lost/lost.css";
import "./vales.css";

/** "used": ese vale ya no sirve. "missing": se abrió la página sin leer ningún QR. "failed": no se llegó a preguntar, y se puede probar otra vez. */
type Step = "ask" | "failed" | "done" | "used" | "missing";

/** Reemplaza a la ficha en la dirección: al recargar, o al cambiar de idioma, se sigue viendo que salió bien. */
const DONE = "#listo";
const PLACES: readonly OptionalPlaceId[] = ["raffle", "stage", "shirts", "coffee"];

async function claimPrize(showPrize: (name: string) => void): Promise<Step> {
  try {
    const response = await fetch("/api/vales", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: location.hash.slice(1) }),
    });
    if (!response.ok) return response.status === 409 || response.status === 400 ? "used" : "failed";
    const { benefit } = await response.json();
    if (typeof benefit === "string") showPrize(benefit);
    history.replaceState(null, "", DONE);
    return "done";
  } catch {
    return "failed";
  }
}

export function VoucherScene() {
  const t = vales[useLang()];
  const [step, setStep] = useState<Step>("ask");
  const [prize, setPrize] = useState("");
  const said = useRef<HTMLDivElement>(null);
  const [, claim, isBusy] = useActionState(async () => {
    tick();
    setStep(await claimPrize(setPrize));
  }, undefined);

  useEffect(() => {
    if (location.hash === DONE) setStep("done");
    else if (location.hash === "") setStep("missing");
  }, []);
  // El botón ya no está: el foco pasa a lo que dice qué pasó.
  useEffect(() => {
    if (step === "done") said.current?.focus({ preventScroll: true });
  }, [step]);

  if (step === "used" || step === "missing") return <LostScene title={t[step]} line={step === "used" ? t.usedLine : t.missingLine} />;

  const isDone = step === "done";
  const hasFailed = step === "failed" && !isBusy;
  return (
    <Scene
      className="island-cover voucher"
      tone="night"
      look={RUMBO_LOOK}
      isle={<FlatMap look={RUMBO_LOOK} places={PLACES} light="night" open={isDone} />}
      action={
        !isDone && (
          <form action={claim}>
            <Boton type="submit" grande disabled={isBusy} aria-busy={isBusy || undefined}>
              {t.claim}
            </Boton>
          </form>
        )
      }
      menu
    >
      {isDone ? (
        <div className="a-la-vista" tabIndex={-1} ref={said}>
          {prize ? <BigName className="sello-cae">{prize}</BigName> : <h1 className="empty-cover-title">{t.done}</h1>}
          <p className="lost-line">{t.doneLine}</p>
        </div>
      ) : (
        <>
          <h1 className="empty-cover-title">{t.title}</h1>
          {hasFailed ? (
            <p className="lost-line voucher-problem" role="alert">
              {t.noAnswer}
            </p>
          ) : (
            <p className="lost-line">{t.line}</p>
          )}
        </>
      )}
    </Scene>
  );
}
