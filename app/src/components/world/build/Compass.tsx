"use client";
// La brújula, que es la marca de Rumbo: siempre dice para dónde conviene seguir. La aguja apunta al lugar que sugiere, y
// tocarla lo pone. No cuenta cuánto falta: una isla con tres lugares está tan lista como una con nueve.
import { useT } from "@/i18n/client.tsx";
import { PLACES } from "@/world/places.ts";
import type { OptionalPlaceId, WorldPlan } from "@/world/types.ts";
import { placeText } from "@/world/place-text.ts";

/** El rumbo de la marca, para cuando no hay nada que sugerir. */
const HEADING = 35;

/** Los ángulos de la isla cuentan desde el frente; una aguja, desde el norte. La fuente está en el centro: no hay a dónde apuntar. */
const needleTo = (id: OptionalPlaceId | null): number => (id === null || PLACES[id].distance === 0 ? HEADING : 180 - PLACES[id].angle);

interface CompassProps {
  plan: WorldPlan;
  suggestion: OptionalPlaceId | null;
  onAdd(id: OptionalPlaceId): void;
}

export function Compass({ plan, suggestion, onAdd }: CompassProps) {
  const t = useT();
  const drawing = (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28" />
      <path className="build-compass-ticks" d="M32 7v4M32 53v4M7 32h4M53 32h4" />
      <g style={{ transform: `rotate(${needleTo(suggestion)}deg)` }}>
        <path className="build-compass-point" d="M32 10 40 32 32 28.5 24 32Z" />
        <path className="build-compass-tail" d="M32 54 24 32 32 35.5 40 32Z" />
      </g>
      <circle className="build-compass-hub" cx="32" cy="32" r="3.5" />
    </svg>
  );
  if (!suggestion) {
    return (
      <p className="build-compass">
        {drawing}
        <span>
          <b>{t("mundo.armar.lista")}</b>
        </span>
      </p>
    );
  }
  return (
    <button type="button" className="build-compass" onClick={() => onAdd(suggestion)}>
      {drawing}
      <span>
        {t("mundo.armar.sumar")} <b>{placeText(t, plan.template, suggestion, "corto")}</b>
      </span>
    </button>
  );
}
