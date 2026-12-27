// Lo que crece y lo que anda alrededor de los lugares: las plantas de la isla, las piedras, el bote y el cohete. Como los
// edificios, cada dibujo está parado en el 0, 0.
import type { ReactNode } from "react";
import type { PlaceId, ThemeId } from "../types.ts";
import type { Paint } from "./palette.ts";
import { Shadow } from "./Shadow.tsx";
import { round } from "./view.ts";

export type PlantId = "palm" | "tajibo" | "toborochi" | "bush" | "rock";

export const PLANTS: Record<PlantId, (props: { c: Paint }) => ReactNode> = {
  palm: ({ c }) => (
    <>
      <Shadow c={c} width={9} height={3} />
      <path d="M0 0C-1-9 1-17 5-24" fill="none" stroke={c("wood")} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M5-24C-2-33-11-29-13-20-8-25-2-26 5-24ZM5-24C10-34 20-31 22-22 17-26 11-27 5-24ZM5-24C2-17-4-14-9-13-7-19-3-23 5-24Z" fill={c("leaf")} />
      <path d="M5-24C0-34 5-39 12-38 9-34 8-29 5-24ZM5-24C13-22 17-17 17-11 12-15 8-19 5-24ZM5-24C-3-31-9-34-15-31-9-31-3-28 5-24Z" fill={c("leafLight")} />
      <path d="M4-22h.01M7.5-22h.01" stroke={c("goldDark")} strokeWidth="3.4" strokeLinecap="round" />
    </>
  ),
  // El árbol amarillo de Santa Cruz, y abajo el toborochi, el panzón de copa rosada
  tajibo: ({ c }) => (
    <>
      <Shadow c={c} width={10} height={3.4} />
      <path d="M0 0V-14M0-9l5-5" stroke={c("woodDark")} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M-13-17a7 6.5 0 0 1 5-9 8.5 8 0 0 1 16-1 6.5 6 0 0 1 4 10c-2 4-8 4-11 2-5 3-13 3-14-2Z" fill={c("goldDark")} />
      <path d="M-12-20a7 6 0 0 1 5-7 8.5 7.5 0 0 1 14.5 0 6.5 6 0 0 1 3 7c-6 4-16 4-22.5 0Z" fill={c("gold")} />
    </>
  ),
  toborochi: ({ c }) => (
    <>
      <Shadow c={c} width={9} height={3} />
      <path d="M-1.5-15-6-20M1.5-15 6-20" stroke={c("woodDark")} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M-3.4 0C-7.5-6-4.5-10-1.8-17H1.8C4.5-10 7.5-6 3.4 0Z" fill={c("woodDark")} />
      <path d="M-14-20a6 6 0 0 1 5-9 7.5 7.5 0 0 1 13-3 7 7 0 0 1 9 7 5 5 0 0 1-3 8c-3 2-6 0-7-1-3 3-7 3-9 1-3 2-7 1-8-3Z" fill={c("bloom")} />
      <path d="M-11-22a5 5 0 0 1 3-6.5 7 6.5 0 0 1 12-2.5 6 6 0 0 1 6 5.5c-5 6-15 7-21 3.5Z" fill={c("bloomLight")} />
    </>
  ),
  bush: ({ c }) => (
    <>
      <Shadow c={c} width={8} height={2.6} />
      <path d="M-8 0a5.5 5.5 0 0 1 1-9 6.5 6.5 0 0 1 12 0 5.5 5.5 0 0 1 3 9Z" fill={c("leaf")} />
      <path d="M-6-5a5 4.5 0 0 1 3-5 6 5.5 0 0 1 8 1c-2 3-7 5-11 4Z" fill={c("leafLight")} />
    </>
  ),
  rock: ({ c }) => (
    <>
      <path d="M-7 1C-8-4-4-7 0-6S8-4 7 1Z" fill={c("metalDark")} />
      <path d="M-6-1C-6-5-3-6 0-5.5S3-3 2-1Z" fill={c("metal")} />
    </>
  ),
};

/** Qué crece al lado de cada lugar, y dónde: corrido en el papel desde el lugar. Lo que va atrás tiene la y negativa. */
const GARDEN: Record<PlaceId, readonly (readonly [PlantId, x: number, y: number, size: number])[]> = {
  gate: [["toborochi", 34, -2, 0.95], ["rock", -31, 6, 1]],
  food: [["palm", 30, -5, 1], ["bush", -26, 11, 0.9]],
  coffee: [["tajibo", 21, -15, 0.9], ["rock", 27, 8, 0.8]],
  shirts: [["toborochi", -31, -8, 1], ["rock", -26, 11, 0.9]],
  booths: [["palm", -32, -6, 1], ["bush", 4, 22, 0.8]],
  raffle: [["tajibo", 27, -13, 0.95], ["bush", 33, 3, 0.8]],
  stage: [["tajibo", 38, 2, 0.95], ["bush", -37, 0, 0.85]],
  vote: [["bush", -20, 6, 0.9]],
  teams: [["palm", -27, -10, 0.95], ["rock", -28, 9, 0.9]],
  fountain: [],
};

export interface GardenPlant {
  key: string;
  x: number;
  y: number;
  draw: ReactNode;
}

/** Las plantas de un lugar, con su punto en el papel para ordenarlas de atrás para adelante. */
export function gardenOf(id: PlaceId, at: { x: number; y: number }, c: Paint): GardenPlant[] {
  return GARDEN[id].map(([plant, dx, dy, size]) => {
    const Plant = PLANTS[plant];
    const [x, y] = [at.x + dx, at.y + dy];
    return { key: `${id} ${plant}`, x, y, draw: <g transform={`translate(${round(x)} ${round(y)}) scale(${size})`}><Plant c={c} /></g> };
  });
}

function Boat({ c }: { c: Paint }) {
  return (
    <>
      <path d="M-19 3c6-2 32-2 38 0-4 4-34 4-38 0Z" fill={c("foam")} opacity=".5" />
      <path d="M-15-5H15C13 1 9 3 5 3H-6C-11 3-14 0-15-5Z" fill={c("ink")} />
      <path d="M-15.5-6.5H15.5L14.8-3.5H-14.8Z" fill={c("cream")} />
      <path d="M0-6V-34" stroke={c("woodDark")} strokeWidth="1.8" />
      <path d="M1.5-33C11-27 14-17 13-9H1.5Z" fill={c("accent")} />
      <path d="M-1.5-29C-7-23-10-15-10.5-9H-1.5Z" fill={c("cream")} />
    </>
  );
}

/** Va dando la vuelta: por eso la estela se dobla. */
function Rocket({ c }: { c: Paint }) {
  return (
    <g transform="rotate(-52)">
      <path d="M-2.6 14C-6 30-14 44-27 55-12 46-1 32 2.6 14Z" fill={c("bulb")} opacity=".3" />
      <path d="M-3.5 11C-3 17 0 22 0 22S3 17 3.5 11Z" fill={c("gold")} />
      <path d="M-6 3-12 12-5 10ZM6 3 12 12 5 10Z" fill={c("accentDark")} />
      <path d="M-7 10C-9-3-5-15 0-20 5-15 9-3 7 10Z" fill={c("cream")} />
      <path d="M2 10C5-3 4-13 0-20 5-15 9-3 7 10Z" fill={c("creamShade")} />
      <path d="M-5-11.5C-3.5-15.5-2-18 0-20 2-18 3.5-15.5 5-11.5Z" fill={c("accent")} />
      <circle cy="-4" r="3.3" fill={c("ink")} />
      <circle cy="-4" r="2" fill={c("water")} />
    </g>
  );
}

/** Lo que anda por afuera: un bote en el mar o un cohete en el cielo. */
export function Traveller({ theme, c }: { theme: ThemeId; c: Paint }) {
  return theme === "orbit" ? <Rocket c={c} /> : <Boat c={c} />;
}
