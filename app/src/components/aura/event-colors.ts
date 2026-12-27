// Los colores del evento para todo lo que va adentro de una escena, y con qué tinta se escribe sobre cada uno.
import { ACCENTS, shadesOf } from "../../world/flat/palette.ts";
import type { AccentId, WorldLook } from "../../world/types.ts";
import type { SceneTone } from "./Scene.tsx";

const [INK, CREAM, TIP] = ["#0f1c2e", "#fff7ec", "#e8541e"] as const;
/** Sobre estos se escribe con tinta, y sobre los otros con crema: es lo que se lee (docs/marca.md). */
const INK_ON: ReadonlySet<AccentId> = new Set(["orange", "yellow", "pink"]);
/** El rosado, tal cual, no llega al contraste que hace falta para una letra chica: va un poco más claro. */
const LIFT: Partial<Record<AccentId, number>> = { pink: 0.2 };

/** Un color corrido hacia otro: 0 es el primero y 1 el segundo. */
function mix(from: string, to: string, share: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * share).toString(16).padStart(2, "0")).join("")}`;
}

/** Lo de arriba del cielo que amanece: el aro más lejano (--ring-5, en scene.css). */
export const DAWN_SKY = "#fbc9a6";

/** El color de arriba de la escena, con el sistema en claro y en oscuro: es el mismo que dibujan FlatSky y los aros. */
export function skyColors(tone: SceneTone, look: Pick<WorldLook, "theme" | "accent">): { day: string; night: string } {
  if (tone === "dawn") return { day: DAWN_SKY, night: DAWN_SKY };
  if (tone === "accent") return { day: eventColors(look)["--event-far"], night: eventColors(look)["--event-far"] };
  const [day, night] = shadesOf(look)[look.theme === "orbit" ? "deep" : "tint"];
  return tone === "night" ? { day: night, night } : { day, night };
}

export interface EventColors {
  "--event": string;
  "--event-dark": string;
  "--event-light": string;
  /** El cielo de una escena del color del evento: al lado de la isla y lejos de ella. Sobre los dos se lee lo que se escribe. */
  "--event-near": string;
  "--event-far": string;
  /** Lo que se escribe sobre el color, y lo que se escribe sobre eso. */
  "--on-event": string;
  "--over-event": string;
  /** La punta de la marca sobre ese color: sobre el naranja va clara, porque si no desaparece. */
  "--tip-on-event": string;
}

export function eventColors({ accent }: { accent: AccentId }): EventColors {
  const [full, dark, light] = [ACCENTS[accent].accent[0], ACCENTS[accent].accentDark[0], ACCENTS[accent].accentLight[0]];
  const isInk = INK_ON.has(accent);
  const base = mix(full, light, LIFT[accent] ?? 0);
  return {
    "--event": full,
    "--event-dark": dark,
    "--event-light": light,
    "--event-near": isInk ? mix(base, light, 0.5) : base,
    "--event-far": isInk ? base : mix(base, dark, 0.6),
    "--on-event": isInk ? INK : CREAM,
    "--over-event": isInk ? CREAM : INK,
    "--tip-on-event": isInk ? CREAM : TIP,
  };
}
