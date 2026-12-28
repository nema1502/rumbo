// La mano de quien juega, con sus monedas: los dedos van atrás de ellas y la palma adelante. Es la primera imagen del juego y la última
// antes del final: de ahí salen, y ahí vuelven las que sobran. Sin hooks.
import type { ReactNode } from "react";

const FINGERS = [
  { x: 60, y: 44, height: 112, tilt: -13 },
  { x: 106, y: 20, height: 130, tilt: -4 },
  { x: 154, y: 20, height: 130, tilt: 4 },
  { x: 200, y: 44, height: 112, tilt: 13 },
] as const;

export function Hand({ children }: { children: ReactNode }) {
  return (
    <div className="game-hand">
      <svg viewBox="0 0 300 340" aria-hidden="true">
        {FINGERS.map(({ x, y, height, tilt }) => (
          <rect key={x} className="hand-finger" x={x} y={y} width="40" height={height} rx="20" transform={`rotate(${tilt} ${x + 20} ${y + height})`} />
        ))}
      </svg>
      {children}
      <svg viewBox="0 0 300 340" aria-hidden="true">
        <path className="hand-sleeve" d="M86 232H214L240 560H60Z" />
        <path className="hand-cuff" d="M88 214H212A8 8 0 0 1 220 222V238A8 8 0 0 1 212 246H88A8 8 0 0 1 80 238V222A8 8 0 0 1 88 214Z" />
        <path className="hand-palm" d="M46 126C46 110 60 104 73 111 112 132 188 132 227 111 240 104 254 110 254 126 254 172 232 200 208 216H92C68 200 46 172 46 126Z" />
        <path className="hand-fold" d="M84 150C118 172 176 174 212 154M196 200C186 186 184 172 190 160" />
        <rect className="hand-palm" x="236" y="70" width="42" height="104" rx="21" transform="rotate(24 257 160)" />
      </svg>
    </div>
  );
}
