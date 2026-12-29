"use client";
// El dado: da otro personaje, en el evento de muestra y en el ropero de cada quien. Gira cada vez que se lo toca, y cae en otra cara.
import "./dice.css";

interface DiceProps {
  /** Cuántas veces se tiró. */
  turn: number;
  label: string;
  onRoll(): void;
}

/** Dónde van los puntos de cada cara, en una caja de 40. */
const [LOW, MIDDLE, HIGH] = [12, 20, 28];
const CORNERS = [[LOW, LOW], [HIGH, HIGH], [HIGH, LOW], [LOW, HIGH], [LOW, MIDDLE], [HIGH, MIDDLE]] as const;
const pipsOf = (face: number): readonly (readonly [number, number])[] => [...CORNERS.slice(0, face - (face % 2)), ...(face % 2 ? [[MIDDLE, MIDDLE] as const] : [])];

export function Dice({ turn, label, onRoll }: DiceProps) {
  const face = ((turn * 5 + 4) % 6) + 1;
  return (
    <button type="button" className="dice" aria-label={label} onClick={onRoll}>
      <svg key={turn} viewBox="0 0 40 40" data-rolled={turn > 0 || undefined} aria-hidden="true">
        <rect className="dice-side" x="4" y="7" width="32" height="32" rx="9" />
        <rect className="dice-face" x="4" y="3" width="32" height="32" rx="9" />
        {pipsOf(face).map(([x, y]) => (
          <circle key={`${x} ${y}`} cx={x} cy={y - 1} r="3.1" />
        ))}
      </svg>
    </button>
  );
}
