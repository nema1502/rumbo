"use client";
// Algo no se pudo: sin señal, la red lenta o la plata de prueba de hoy, terminada. También es una escena, con un botón para seguir desde
// donde quedó. Lo que ya estaba en la red sigue ahí.
import { useEffect, useRef } from "react";
import { Dial } from "@/components/aura/Dial.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import type { Trouble } from "./steps.ts";
import "../pool.css";

interface GameTroubleProps {
  look: WorldLook;
  kind: Trouble;
  /** Seguir desde donde quedó. Sin esto, el juego no se puede jugar ahora. */
  onAgain?: () => void;
}

/** Con estas no hay cómo seguir en este momento: se ofrece el evento de muestra. */
const isDeadEnd = (kind: Trouble): boolean => kind === "full" || kind === "over";

export function GameTrouble({ look, kind, onAgain }: GameTroubleProps) {
  const t = useT();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const action =
    isDeadEnd(kind) || !onAgain ? (
      <BotonEnlace href="/e/community-hackathon" prefetch={false}>
        {t("auspiciar.falla.muestra")}
      </BotonEnlace>
    ) : (
      <Boton onClick={kind === "changed" ? () => location.reload() : onAgain}>{t(kind === "changed" ? "auspiciar.falla.empezar" : "auspiciar.falla.seguir")}</Boton>
    );
  return (
    <Scene tone="night" look={look} className="pool-offline game-trouble" action={action}>
      <SceneBar aside={t("auspiciar.prueba")} />
      <Dial lights={[]} needle="search" />
      <h1 ref={title} tabIndex={-1} role="alert">
        {t(`auspiciar.falla.${kind}.titulo`)}
      </h1>
      <p>{t(`auspiciar.falla.${kind}.texto`)}</p>
    </Scene>
  );
}
