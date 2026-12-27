"use client";
// Las opciones de una votación son banderas: grandes, se tocan, y la elegida se adelanta. Por debajo son los botones de opción de
// siempre, así se eligen también con el teclado y las lee un lector de pantalla.
import { useId, type CSSProperties } from "react";
import { eventColors } from "@/components/aura/event-colors.ts";
import { nameSize } from "@/components/aura/big-name.ts";
import type { AccentId } from "@/world/types.ts";

/** De qué color va cada una. Las de al lado se distinguen también de lejos y sin ver bien los colores: van alternando claras y oscuras. */
const CLOTHS: readonly AccentId[] = ["orange", "green", "yellow", "violet", "pink", "blue"];
export const clothOf = (option: number): CSSProperties => eventColors({ accent: CLOTHS[option % CLOTHS.length]! }) as CSSProperties;

/** El lugar del nombre en la tela, en un celular de 390. Con muchas opciones las banderas son más bajas. */
const ROOMY = { width: 230, height: 62, most: 40 }, TIGHT = { width: 230, height: 40, most: 27 };
/** El mismo dibujo en un celular más angosto. */
const inScale = (size: number): string => `min(${size}px, ${((size / 390) * 100).toFixed(2)}vw)`;
/** Desde cuántas opciones ya no entran grandes en una pantalla. */
const MANY = 5;

interface VoteFlagsProps {
  question: string;
  options: readonly { label: string }[];
  chosen: number | null;
  onChoose: (option: number) => void;
  /** Cambia cuando se quiso votar sin elegir: las banderas flamean, que es la forma de decir "tocá una". */
  nudge: number;
}

export function VoteFlags({ question, options, chosen, onChoose, nudge }: VoteFlagsProps) {
  const id = useId();
  const room = options.length >= MANY ? TIGHT : ROOMY;
  return (
    <fieldset className="vote-flags" data-many={options.length >= MANY || undefined} data-chosen={chosen !== null || undefined}>
      <legend className="oculto-visual">{question}</legend>
      {options.map(({ label }, i) => (
        <label key={i} className="vote-flag" style={{ ...clothOf(i), "--turn": i } as CSSProperties}>
          <input type="radio" name={`${id}-opcion`} value={i} checked={chosen === i} onChange={() => onChoose(i)} />
          <span key={nudge} className="vote-cloth" data-nudge={nudge > 0 || undefined} style={{ fontSize: inScale(nameSize(label, room)) }} data-dato>
            {label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
