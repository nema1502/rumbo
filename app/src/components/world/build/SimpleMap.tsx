"use client";
// Elegir el mapa simple: la isla dibujada, sin bajar nada más. Está al elegir el tipo de evento, antes de que baje el motor, y en
// "Más opciones" para quien ya está armando. Lo que hace y dónde viene puesto solo: src/world/simple-map.ts.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { chooseSimpleMap, useSimpleMap } from "@/world/simple-map.ts";

/** Lo que tiene un interruptor, se vea como se vea. */
function useSwitch() {
  const t = useT();
  const isSimple = useSimpleMap();
  return {
    label: t("mundo.armar.mapa"),
    button: {
      type: "button",
      role: "switch",
      "aria-checked": isSimple,
      "aria-description": t("mundo.armar.mapa.ayuda"),
      title: t("mundo.armar.mapa.ayuda"),
      onClick: () => chooseSimpleMap(!isSimple),
    } as const,
  };
}

/** Al elegir qué se arma: una pieza en la esquina, como las de la bandeja. */
export function SimpleMapPiece() {
  const { label, button } = useSwitch();
  return (
    <button className="choose-simple" {...button}>
      <span>
        <Icon name="map" />
      </span>
      {label}
    </button>
  );
}

/** En una ficha: un renglón, como las otras opciones. */
export function SimpleMapOption() {
  const { label, button } = useSwitch();
  return (
    <button className="build-option" {...button}>
      <Icon name="map" />
      <strong>{label}</strong>
      <span className="build-switch" aria-hidden="true" />
    </button>
  );
}
