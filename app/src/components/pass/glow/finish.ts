// De qué está hecha la credencial del final. Son tres, para tres gustos, y ninguna se compra: la negra, que es la que sale de entrada,
// la del color del evento y la de cromo. Acá está todo lo que cambia de una a otra, menos cómo se pinta (light.glsl.ts): lo usan la
// pantalla, el marco quieto, la imagen y el video, y por eso los cuatro muestran la misma.
import { ACCENTS } from "../../../world/flat/palette.ts";
import type { AccentId } from "../../../world/types.ts";
import { lettersOn, lightOf, skyAt, type Sky, type SkyLight } from "./sky.ts";

/** En el orden de las fichas, y con el número con que las conoce la placa (uFinish). */
export const FINISHES = ["black", "color", "chrome"] as const;
export type FinishId = (typeof FINISHES)[number];

/** Los tres tonos de un metal: donde le da la luz, el suyo y la sombra. */
type Metal = readonly [bright: string, mid: string, dark: string];
const GOLD: Metal = ["#ffe9ae", "#f5c451", "#c2831d"];
const SILVER: Metal = ["#ffffff", "#c6cde2", "#7480a6"];
/** Sobre una credencial amarilla el oro no se ve: ahí el número va estampado en tinta. */
const INK: Metal = ["#7d93bb", "#1c3252", "#0b1626"];
/** El número de la negra es un espejo: necesita más luz arriba y más sombra abajo. */
const MIRROR: Metal = ["#fff0bf", "#f2b83c", "#9a5a0c"];
/** Y el de la de cromo, acero azulado. */
const STEEL: Metal = ["#9fb4e6", "#2c4274", "#0b1430"];

export interface Dress {
  finish: FinishId;
  /** El cielo de su hora, de afuera hacia adentro, y con qué luz se escribe encima. */
  sky: Sky;
  light: SkyLight;
  /** Lo que se lee sobre la credencial, y su borde. */
  ink: string;
  edge: string;
  /** El papel donde va el nombre. */
  tag: { paper: string; ink: string; line: string };
  metal: Metal;
  stamp: Metal;
  /** La credencial sin la luz de la placa: el centro y el borde. */
  ground: readonly [near: string, far: string];
  /** Con qué luz se dibuja la isla: en la negra es de noche, y tiene sus ventanas prendidas. */
  isle: "day" | "night";
}

export function dressOf(finish: FinishId, hour: number, accent: AccentId): Dress {
  const sky = skyAt(hour, finish);
  const base = { finish, sky, light: lightOf(hour, finish), ...lettersOn(accent, finish) };
  if (finish === "black") {
    return { ...base, tag: { paper: "#0a0a0e", ink: "#ffe9ae", line: "#c2831d" }, metal: GOLD, stamp: MIRROR, ground: ["#16161d", "#050507"], isle: "night" };
  }
  if (finish === "chrome") {
    return { ...base, tag: { paper: "#ffffff", ink: "#0f1c2e", line: "#c6cde2" }, metal: SILVER, stamp: STEEL, ground: ["#ffffff", "#dfe3f4"], isle: "day" };
  }
  const full = ACCENTS[accent].accent[0];
  return { ...base, tag: { paper: "#fff7ec", ink: "#0f1c2e", line: "#fff7ec" }, metal: GOLD, stamp: accent === "yellow" ? INK : GOLD, ground: [full, full], isle: "day" };
}

// ---------- La elegida ----------

const KEY = "rumbo.finish";

/** La que eligió en este navegador. Sin elegir, o si no deja guardar nada, la negra. */
export function keptFinish(): FinishId {
  try {
    const kept = localStorage.getItem(KEY);
    return FINISHES.find((finish) => finish === kept) ?? FINISHES[0];
  } catch {
    return FINISHES[0];
  }
}

export function keepFinish(finish: FinishId): void {
  try {
    localStorage.setItem(KEY, finish);
  } catch {
    /* en una ventana privada vale para esta vez */
  }
}
