// La luz de tu hora: el cielo que toma la credencial según cuándo la leyeron en la puerta. Cada cielo va de afuera hacia adentro.
// Ninguno vale más que otro: llegar de noche es tan lindo como abrir el día. Y con qué se escribe encima.
import { ACCENTS } from "../../../world/flat/palette.ts";
import type { AccentId } from "../../../world/types.ts";
import { partOf } from "../../scene/hour.ts";
import type { FinishId } from "./finish.ts";

export type Sky = readonly [string, string, string, string, string];
type Hours = Record<"dawn" | "morning" | "afternoon" | "dusk" | "night", Sky>;

const SKIES: Record<FinishId, Hours> = {
  // En la negra afuera no hay cielo: la hora es el resplandor que sale de atrás, y se apaga antes de llegar al borde de la pantalla
  black: {
    dawn: ["#080509", "#2c1440", "#c04a72", "#ffa470", "#fff0dc"],
    morning: ["#040809", "#052a2f", "#087378", "#1fd1c6", "#ccfff4"],
    afternoon: ["#080604", "#2f1c05", "#8f5710", "#ffb52b", "#fff1bd"],
    dusk: ["#080408", "#390c37", "#a91f5f", "#ff5c26", "#ffc795"],
    night: ["#04060c", "#0a194c", "#1541bb", "#2f80ff", "#c6e5ff"],
  },
  color: {
    dawn: ["#f9b48f", "#fbc4a0", "#fdd6b4", "#ffe8cc", "#fff4e0"],
    morning: ["#a9dad9", "#bce4e0", "#cfede7", "#e2f5ef", "#f3fbf7"],
    afternoon: ["#f5c451", "#f8d074", "#fadc95", "#fce8b7", "#fff4d8"],
    dusk: ["#e8541e", "#f07443", "#f6946b", "#fbb795", "#ffdcc6"],
    night: ["#0b1626", "#14294a", "#1f3f6e", "#3563a0", "#6f9fe4"],
  },
  // En la de cromo el cielo es apenas un tinte: el color lo pone el nácar
  chrome: {
    dawn: ["#f0dfe4", "#f6e4e2", "#fcebe2", "#fff3e8", "#fffaf4"],
    morning: ["#d9e9f0", "#dff1f3", "#e7f7f5", "#f0fcf9", "#fafffd"],
    afternoon: ["#efe8de", "#f5eedf", "#fbf4e2", "#fffaea", "#fffdf6"],
    dusk: ["#eddce9", "#f4dfe6", "#fbe5e3", "#ffefe8", "#fff9f5"],
    night: ["#d5dcf2", "#dde4f8", "#e6ecfc", "#f0f4ff", "#fafbff"],
  },
};

/** El día tiene dos cielos: el de la mañana y, desde el mediodía, el de la tarde. */
const NOON = 12;

export function skyAt(hour: number, finish: FinishId = "color"): Sky {
  const part = partOf(hour);
  return SKIES[finish][part === "day" ? (hour < NOON ? "morning" : "afternoon") : part];
}

/** Con qué se escribe sobre ese cielo. Al atardecer es del color del botón, así que el botón se da vuelta; de noche, también la letra. */
export type SkyLight = "day" | "dusk" | "night";
export function lightOf(hour: number, finish: FinishId = "color"): SkyLight {
  if (finish !== "color") return finish === "black" ? "night" : "day";
  const part = partOf(hour);
  return part === "dawn" ? "day" : part;
}

/** Lo que se lee encima del arcoíris lleva un borde, como una calcomanía: el tono más hondo del evento o, con tinta, uno claro. */
export function lettersOn(accent: AccentId, finish: FinishId = "color"): { ink: string; edge: string } {
  if (finish === "black") return { ink: "#fff7ec", edge: "#060609" };
  if (finish === "chrome") return { ink: "#0f1c2e", edge: "#ffffff" };
  const { accentDark, accentLight } = ACCENTS[accent];
  return accent === "yellow" ? { ink: "#0f1c2e", edge: accentLight[0] } : { ink: "#fff7ec", edge: accentDark[1] };
}
