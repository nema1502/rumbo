"use client";
// En este servidor la credencial queda en la cuenta propia: primero se entra, y después se vuelve a esta misma entrada.
import Link from "next/link";
import type { ReactNode } from "react";
import { BigName } from "@/components/aura/BigName.tsx";
import { Person } from "@/components/aura/Person.tsx";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Why } from "@/components/aura/Why.tsx";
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
          <BotonEnlace href={href}>{t("aura.entrar")}</BotonEnlace>
          <Link className="enlace scene-note" href={back}>
            {t("evento.form.volver")}
          </Link>
        </>
      }
    >
      <SceneBar event={event} />
      <div className="ask">
        <BigName height={110} most={52}>
          {t("aura.entraPrimero")}
        </BigName>
        <Why title={t("aura.porque")}>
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
