// Las muestras del ropero: cada cabeza, cada ropa y cada figura en chico, dibujadas con las mismas piezas que la figura grande y del color que
// van a quedar. No usan hooks.
import type { ReactNode } from "react";
import { HEADS, OUTFITS, wear, withHead, type Character } from "@/components/scene/person/character.ts";
import { heroShape, type HeroFinish } from "@/components/scene/person/Hero.tsx";
import { BUST_BOX, Bust, OUTFIT_BOX, Outfit } from "@/components/scene/person/hero/Coat.tsx";
import { Flower, GOLD } from "@/components/scene/person/hero/kit.tsx";

const Sample = ({ box, children }: { box: string; children: ReactNode }) => (
  <svg viewBox={box} aria-hidden="true">
    {children}
  </svg>
);

/** Cada cabeza, con la cara y el pelo de la persona. Los detalles no van: taparían lo que se está eligiendo. */
export const headSamples = (character: Character, finish: HeroFinish): ReactNode[] =>
  HEADS.map((_, head) => (
    <Sample key={head} box={BUST_BOX}>
      <Bust look={{ ...wear(withHead(character, head)), glasses: false, hoops: false, flower: false }} finish={finish} />
    </Sample>
  ));

export const outfitSamples = (skirt: boolean, character: Character, finish: HeroFinish): ReactNode[] =>
  OUTFITS.map((_, outfit) => (
    <Sample key={outfit} box={OUTFIT_BOX}>
      <Outfit look={wear({ ...character, outfit, skirt, vivid: true, wheelchair: false })} finish={finish} />
    </Sample>
  ));

/** La figura grande en una sola pieza de oro: lo que cambia de una a otra es la silueta. */
export const FIGURES = [0, 1, 2] as const;
export const figureSamples = (character: Character): ReactNode[] =>
  FIGURES.map((figure) => (
    <Sample key={figure} box="-22 -24 288 364">
      <path d={heroShape(wear({ ...character, figure })).join("")} />
    </Sample>
  ));

// ---------- Los botones que prenden y apagan un detalle ----------

const Line = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const DETAILS = {
  glasses: <Line d="M2.8 13.6a4 4 0 1 0 8 0 4 4 0 0 0-8 0zM13.2 13.6a4 4 0 1 0 8 0 4 4 0 0 0-8 0zM10.7 12.8c.8-.8 1.8-.8 2.6 0M2.8 13 4.6 7.2M21.2 13l-1.8-5.8" />,
  flower: (
    <Sample box="0 0 24 24">
      <Flower x={12} y={12.6} r={9.6} />
    </Sample>
  ),
  hoops: (
    <svg viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="2.2" aria-hidden="true">
      <path d="M12 4.8a8 8 0 1 0 .1 0" />
      <path d="M12 2.2a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" fill={GOLD} stroke="none" />
    </svg>
  ),
  lashes: <Line d="M3.4 13.6c4.4-5.4 12.8-5.4 17.2 0-4.4 4.6-12.8 4.6-17.2 0zM12 15.4a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.8 10.6 3.8 8M9.4 8.9 8.4 5.9M14.6 8.9l1-3M18.2 10.6l2-2.6" />,
  skirt: <Line d="M8.4 4.5h7.2l4 14.4c-5 1.6-10.2 1.6-15.2 0zM10.4 4.8 8.8 19.8M13.6 4.8l1.6 15" />,
  wheelchair: <Line d="M10 5.6a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM10 8.4v6.2h5.6l2.6 5.2M10 11h5M7.4 12.4a4.9 4.9 0 1 0 7.2 5.8" />,
} as const;

/** La gota, llena con el color que se ve ahora. */
export const Paint = ({ color }: { color: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.6c4.3 5.1 6.8 8.3 6.8 11.8a6.8 6.8 0 0 1-13.6 0c0-3.5 2.5-6.7 6.8-11.8z" fill={color} stroke="#fff7ec" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M8.6 14.6a3.6 3.6 0 0 0 2.6 3.3" fill="none" stroke="#fff7ec" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
  </svg>
);
