"use client";
// El equipo ya tiene su lugar. Cada quien tiene su propia credencial: si de este servidor no salen correos no se dice que salieron, y
// abajo queda el enlace de cada integrante para pasárselo.
import type { ReactNode } from "react";
import type { TeamFormState } from "@/app/e/[slug]/equipo/actions.ts";
import { AlInicio } from "@/components/AlInicio.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { Scene, SceneMore, type SceneTone } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { BotonCopiarEnlace } from "@/components/evento/BotonCopiarEnlace.tsx";
import { Aviso, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import { Lineup } from "./Lineup.tsx";
import { Stage } from "./Stage.tsx";
import "./entry.css";

interface TeamDoneProps {
  tone: SceneTone;
  look: WorldLook;
  event: string;
  isle: ReactNode;
  done: NonNullable<TeamFormState["done"]>;
  back: string;
}

export function TeamDone({ tone, look, event, isle, done, back }: TeamDoneProps) {
  const t = useT();
  return (
    <>
      <Scene className="signup-scene" tone={tone} look={look} action={<BotonEnlace href={back}>{t("kit.equipo.volver")}</BotonEnlace>}>
        <SceneBar event={event} />
        <AlInicio />
        <div className="ask">
          <BigName height={130} most={66}>
            {done.team}
          </BigName>
          <p className="ask-done">{t(done.emailed ? "escena.equipo.listoCorreo" : "escena.equipo.listo")}</p>
          {done.failed > 0 && <Aviso tono="alerta">{t("kit.equipo.listoParcial", { n: done.failed })}</Aviso>}
        </div>
        <Stage isle={isle}>
          <Lineup names={done.members.map(({ name }) => name)} current={null} open={-1} isDone />
        </Stage>
      </Scene>
      {!done.emailed && (
        <SceneMore>
          <ul className="team-links">
            {done.members.map(({ name, path }, i) => (
              <li key={i}>
                <strong data-dato>{name}</strong>
                {path ? (
                  <>
                    <a className="boton boton-secundario" href={path}>
                      {t("escena.abrirla")}
                    </a>
                    <BotonCopiarEnlace href={path} etiqueta={t("evento.listo.copiar")} listo={t("evento.listo.copiado")} />
                  </>
                ) : (
                  <span>{t("kit.equipo.listoYaTenia")}</span>
                )}
              </li>
            ))}
          </ul>
        </SceneMore>
      )}
    </>
  );
}
