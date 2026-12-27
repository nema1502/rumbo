// La luz de tu hora: el cielo que toma la credencial según cuándo la leyeron en la puerta. Cada cielo va de afuera hacia adentro.
// Ninguno vale más que otro: llegar de noche es tan lindo como abrir el día. Y con qué se escribe encima.
import { ACCENTS } from "../../../world/flat/palette.ts";
import type { AccentId } from "../../../world/types.ts";
import { partOf } from "../../aura/hour.ts";

type Sky = readonly [string, string, string, string, string];

const DAWN: Sky = ["#f9b48f", "#fbc4a0", "#fdd6b4", "#ffe8cc", "#fff4e0"];
const MORNING: Sky = ["#a9dad9", "#bce4e0", "#cfede7", "#e2f5ef", "#f3fbf7"];
const AFTERNOON: Sky = ["#f5c451", "#f8d074", "#fadc95", "#fce8b7", "#fff4d8"];
const DUSK: Sky = ["#e8541e", "#f07443", "#f6946b", "#fbb795", "#ffdcc6"];
const NIGHT: Sky = ["#0b1626", "#14294a", "#1f3f6e", "#3563a0", "#6f9fe4"];

/** El día tiene dos cielos: el de la mañana y, desde el mediodía, el de la tarde. */
const NOON = 12;

export function skyAt(hour: number): Sky {
  return { dawn: DAWN, day: hour < NOON ? MORNING : AFTERNOON, dusk: DUSK, night: NIGHT }[partOf(hour)];
}

/** Con qué se escribe sobre ese cielo. Al atardecer es del color del botón, así que el botón se da vuelta; de noche, también la letra. */
export type SkyLight = "day" | "dusk" | "night";
export function lightOf(hour: number): SkyLight {
  const part = partOf(hour);
  return part === "dawn" ? "day" : part;
}

/** Lo que se lee encima del arcoíris lleva un borde, como una calcomanía: el tono más hondo del evento o, con tinta, uno claro. */
export function lettersOn(accent: AccentId): { ink: string; edge: string } {
  const { accentDark, accentLight } = ACCENTS[accent];
  return accent === "yellow" ? { ink: "#0f1c2e", edge: accentLight[0] } : { ink: "#fff7ec", edge: accentDark[1] };
}
