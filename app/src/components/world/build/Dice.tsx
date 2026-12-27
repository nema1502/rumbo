"use client";
// El dado que tira la isla entera. Rueda, y cada vez cae en otra cara.
import { useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { DICE_ID, throwDice, type BuildAction } from "./state.ts";

/** Los puntos de cada cara, en una grilla de tres por tres: la fila y la columna, de -1 a 1. */
const CORNERS = [[-1, -1], [1, 1]] as const;
const OTHER_CORNERS = [[-1, 1], [1, -1]] as const;
const FACES: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  CORNERS,
  [...CORNERS, [0, 0]],
  [...CORNERS, ...OTHER_CORNERS],
  [...CORNERS, ...OTHER_CORNERS, [0, 0]],
  [...CORNERS, ...OTHER_CORNERS, [0, -1], [0, 1]],
];
/** La primera que se ve: la de cinco es la que se reconoce de lejos. */
const FIRST_FACE = 4;

export function Dice({ dispatch }: { dispatch(action: BuildAction): void }) {
  const t = useT();
  const [{ face, rolls }, setRoll] = useState({ face: FIRST_FACE, rolls: 0 });
  const roll = () => {
    // Nunca la misma cara dos veces: parecería que no rodó.
    setRoll({ face: (face + 1 + Math.floor(Math.random() * (FACES.length - 1))) % FACES.length, rolls: rolls + 1 });
    dispatch({ type: "roll", luck: throwDice() });
    // En un celular se siente en la mano.
    navigator.vibrate?.(14);
  };
  return (
    <button type="button" id={DICE_ID} className="build-dice" aria-label={t("mundo.armar.dado")} title={t("mundo.armar.dado")} onClick={roll}>
      {/* Con cada tiro se dibuja de nuevo, y rueda. */}
      <svg viewBox="-16 -16 32 32" aria-hidden="true" key={rolls} data-rolled={rolls > 0 || undefined}>
        <rect x="-13" y="-13" width="26" height="26" rx="7.5" />
        {FACES[face]!.map(([row, column]) => (
          <circle key={`${row} ${column}`} cx={column * 6.6} cy={row * 6.6} r="2.5" />
        ))}
      </svg>
    </button>
  );
}
