"use client";
// Lo de arriba de una escena, en lugar de la cabecera: la marca, chica, el nombre del evento y el menú.
import type { ReactNode } from "react";
import { Marca } from "@/components/Marca.tsx";
import { useT } from "@/i18n/client.tsx";
import { SceneMenu } from "./SceneMenu.tsx";

interface SceneBarProps {
  /** El nombre del evento. Sin él va el de Rumbo, al lado de la marca. */
  event?: string;
  /** Un dato corto a la derecha: el número de la credencial, la hora, "Cerrado". */
  aside?: ReactNode;
}

export function SceneBar({ event, aside }: SceneBarProps) {
  const t = useT();
  return (
    <div className="scene-bar" data-named={event ? "" : undefined}>
      <Marca etiqueta={t("nav.inicio")} />
      {event && (
        <span className="scene-bar-event" data-dato>
          {event}
        </span>
      )}
      <span className="scene-bar-aside">{aside}</span>
      <SceneMenu />
    </div>
  );
}
