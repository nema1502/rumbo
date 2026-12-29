"use client";
// En este servidor la credencial queda en la cuenta propia: primero se entra, y después se vuelve a esta misma entrada.
import Link from "next/link";
import type { ReactNode } from "react";
import { BigName } from "@/components/scene/BigName.tsx";
import { Person } from "@/components/scene/Person.tsx";
import { Scene, type SceneTone } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { Aviso, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import { Stage } from "./Stage.tsx";

interface SignInFirstProps {
  tone: SceneTone;
  look: WorldLook;
  event: string;
  isle: ReactNode;
  isPaid: boolean;
  href: string;
  /** La cuenta abierta no es la de la sesión, o algo falló al cerrarla. */
  problem: string | null;
  back: string;
}

export function SignInFirst({ tone, look, event, isle, isPaid, href, problem, back }: SignInFirstProps) {
  const t = useT();
  return (
    <Scene
      className="signup-scene"
      tone={tone}
      look={look}
      action={
        <>
          {problem && <Aviso tono="alerta">{problem}</Aviso>}
          <BotonEnlace href={href}>{t("escena.entrar")}</BotonEnlace>
          <Link className="enlace scene-note" href={back}>
            {t("evento.form.volver")}
          </Link>
        </>
      }
    >
      <SceneBar event={event} />
      <div className="ask">
        <BigName height={110} most={52}>
          {t("escena.entraPrimero")}
        </BigName>
        <Why title={t("escena.porque")}>
          <p>{t(isPaid ? "evento.cuenta.bajadaPago" : "evento.cuenta.bajadaGratis")}</p>
          <p>{t("evento.cuenta.custodia")}</p>
        </Why>
      </div>
      <Stage isle={isle}>
        <div className="stage-who">
          <Person className="me" seed="" bare />
        </div>
      </Stage>
    </Scene>
  );
}
