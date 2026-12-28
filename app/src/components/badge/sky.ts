// El cielo de atrás de la medalla: la hora en que esa persona entró, en sus tonos más hondos y de afuera hacia adentro. Es siempre hondo
// porque el oro, sobre un cielo claro, se lava: así brilla a cualquier hora. El claro, el de esa misma hora, es el que se ve por el hueco
// de la medalla, como una ventana prendida (pass/glow/sky.ts). Con estos se escribe siempre en crema.
import { partOf } from "../scene/hour.ts";
import { skyAt } from "../pass/glow/sky.ts";

export type DeepSky = readonly [far: string, middle: string, near: string];

const DAWN: DeepSky = ["#3b2350", "#6d3f73", "#8f4468"];
const MORNING: DeepSky = ["#0d3a4b", "#12536a", "#1b6a82"];
const AFTERNOON: DeepSky = ["#4a1f14", "#7a3420", "#97431f"];
const DUSK: DeepSky = ["#231f4c", "#43306e", "#6d3a78"];
/** La de la noche ya es honda: es la misma. */
const NIGHT = skyAt(0).slice(0, 3) as unknown as DeepSky;

/** El día tiene dos: el de la mañana y, desde el mediodía, el de la tarde. */
const NOON = 12;

export function deepSkyAt(hour: number): DeepSky {
  return { dawn: DAWN, day: hour < NOON ? MORNING : AFTERNOON, dusk: DUSK, night: NIGHT }[partOf(hour)];
}

/** Para la hoja de estilos (.badge-sky, en badge.css). */
export const skyStyle = (sky: DeepSky): Record<`--sky-${number}`, string> => Object.fromEntries(sky.map((color, i) => [`--sky-${i}`, color]));
