// De qué está hecha la credencial del final. Son tres, para tres gustos, y ninguna se compra: la negra, que es la que sale de entrada,
// la del color del evento y la de cromo. Acá está todo lo que cambia de una a otra, menos cómo se pinta (light.glsl.ts): lo usan la
// pantalla, el marco quieto, la imagen y el video, y por eso los cuatro muestran la misma.
import { ACCENTS } from "../../../world/flat/palette.ts";
import type { AccentId } from "../../../world/types.ts";
import { decodeCharacter } from "../../scene/person/character.ts";
import { DIAL, ECLIPSE, LOW_ECLIPSE, type Middle } from "./layout.ts";
import type { Lean } from "./lean.ts";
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
/** El oro del número de la negra, donde no hay espejo: el canto. */
const COIN: Metal = ["#fff0bf", "#f2b83c", "#9a5a0c"];
/** Y el de la de cromo, acero azulado. */
const STEEL: Metal = ["#ffffff", "#2c4274", "#0b1430"];

/** Lo que espeja un metal pulido: el cielo arriba, el piso abajo y, entre los dos, la raya oscura del horizonte. Cada tono dice a qué
    altura de la cifra va, de arriba hacia abajo. */
export type Mirror = readonly (readonly [at: number, color: string])[];
/** El horizonte del oro no baja de ese marrón: más oscuro, en chico parte la cifra en dos. */
const GOLD_MIRROR: Mirror = [[0, "#fff6d2"], [0.16, "#ffdf86"], [0.44, "#e09a22"], [0.535, "#8a4d09"], [0.55, "#5a3206"], [0.64, "#8a5110"], [0.84, "#e2a02c"], [1, "#ffe9ae"]];
const CHROME_MIRROR: Mirror = [
  [0, "#ffffff"], [0.18, "#dfe7ff"], [0.42, "#93a8e6"], [0.515, "#4b5da6"], [0.535, "#080c1e"], [0.62, "#1f2b5c"], [0.74, "#7d86cf"], [0.88, "#e9c9f2"], [1, "#ffffff"],
];

/** Dónde está la lámpara cuando nadie mueve nada: arriba y a la izquierda, como el sol de la isla. */
const SUN: Lean = [-0.3, -0.55];
/** En la negra está más baja: el destello del eclipse queda a las diez, y ni la frase ni el número lo tapan. */
const TEN: Lean = [-0.58, -0.3];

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
  /** Lo que espeja el número. Null si es un metal mate, de un solo tono. */
  mirror: Mirror | null;
  /** Lo que va en el medio, y desde dónde le llega la luz. */
  middle: Middle;
  lamp: Lean;
  /** La credencial sin la luz de la placa: el centro y el borde. */
  ground: readonly [near: string, far: string];
  /** Con qué luz se dibuja la isla: en la negra es de noche, con el aro de obsidiana y sus luces prendidas. */
  isle: "day" | "eclipse";
}

/** `eventLines`: en cuántos renglones va el nombre del evento (eventOnCard, en layout.ts). */
export function dressOf(finish: FinishId, hour: number, accent: AccentId, eventLines = 1): Dress {
  const sky = skyAt(hour, finish);
  const base = { finish, sky, light: lightOf(hour, finish), ...lettersOn(accent, finish) };
  if (finish === "black") {
    return { ...base, tag: { paper: "#0a0a0e", ink: "#ffe9ae", line: "#c2831d" }, metal: GOLD, stamp: COIN, mirror: GOLD_MIRROR, middle: eventLines > 2 ? LOW_ECLIPSE : ECLIPSE, lamp: TEN, ground: ["#16161d", "#050507"], isle: "eclipse" };
  }
  if (finish === "chrome") {
    return { ...base, tag: { paper: "#ffffff", ink: "#0f1c2e", line: "#c6cde2" }, metal: SILVER, stamp: STEEL, mirror: CHROME_MIRROR, middle: DIAL, lamp: SUN, ground: ["#ffffff", "#dfe3f4"], isle: "day" };
  }
  const full = ACCENTS[accent].accent[0];
  return { ...base, tag: { paper: "#fff7ec", ink: "#0f1c2e", line: "#fff7ec" }, metal: GOLD, stamp: accent === "yellow" ? INK : GOLD, mirror: null, middle: DIAL, lamp: SUN, ground: [full, full], isle: "day" };
}

// ---------- La elegida ----------

const KEY = "rumbo.finish";

/** La que eligió en este navegador, o null si no eligió ninguna o no deja guardar nada. */
export function chosenFinish(): FinishId | null {
  try {
    const kept = localStorage.getItem(KEY);
    return FINISHES.find((finish) => finish === kept) ?? null;
  } catch {
    return null;
  }
}
/** El de un personaje armado. Sin personaje, la negra. */
export const finishOf = (character: string | null | undefined): FinishId => FINISHES[decodeCharacter(character)?.finish ?? 0]!;

/** Sin elegir, la negra. */
export const keptFinish = (): FinishId => chosenFinish() ?? FINISHES[0];

export function keepFinish(finish: FinishId): void {
  try {
    localStorage.setItem(KEY, finish);
  } catch {
    /* en una ventana privada vale para esta vez */
  }
}
