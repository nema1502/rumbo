"use client";
// Los segundos en que la red guarda la plata: de noche, la aguja busca alrededor de la moneda, y cada paso que se termina de verdad prende
// una luz del aro. Con las tres, se cierra.
import { useEffect, useRef } from "react";
import { Dial } from "@/components/scene/Dial.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { useT } from "@/i18n/client.tsx";
import type { Doing } from "@/lib/sponsor/desk.ts";
import type { WorldLook } from "@/world/types.ts";
import { lightsOf } from "./seat-view.ts";
import "./seat.css";

interface PuttingSceneProps {
  look: WorldLook;
  event: string;
  /** Lo que se está poniendo, ya escrito. */
  total: string;
  doing: Doing;
  /** Ya entró: falta que amanezca. */
  hasLanded: boolean;
}

export function PuttingScene({ look, event, total, doing, hasLanded }: PuttingSceneProps) {
  const t = useT();
  const line = useRef<HTMLParagraphElement>(null);
  // El botón que se tocó ya no está: el foco pasa a lo que dice qué se espera.
  useEffect(() => line.current?.focus({ preventScroll: true }), []);
  return (
    <Scene tone="night" look={look} className="seat-putting">
      <SceneBar event={event} />
      <Dial needle="search" lights={lightsOf(doing, hasLanded)}>
        <b className="seat-coin" data-dato>
          {total}
        </b>
      </Dial>
      <p className="seat-doing a-la-vista" role="status" tabIndex={-1} ref={line}>
        {t(`auspicia.poniendo.${hasLanded ? "listo" : (doing ?? "account")}`)}
      </p>
      <p className="scene-note">{hasLanded ? "\u00a0" : t("auspicia.poniendo.espera")}</p>
    </Scene>
  );
}
