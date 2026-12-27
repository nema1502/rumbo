// La luz de una hora, para el cielo de cada isla del álbum: a qué parte del día se parece, de qué color es y por dónde anda el
// sol. Las horas son las mismas con las que el motor mueve su luz (world/engine/view/daylight.ts).
import { hourIn } from "../../world/clock.ts";
import type { AccentId, WorldLook } from "../../world/types.ts";
import { isOn, type EventClock } from "./shelf.ts";

/** La hora que alumbra a un evento, en su lugar: la de ahora si está pasando, y si no, la de su comienzo. */
export function eventHour(event: EventClock, now: number): number {
  return hourIn(isOn(event, now) ? now : Date.parse(event.startsAt), event.timezone);
}

// ---------- La parte del día ----------

export type DayPart = "dawn" | "day" | "dusk" | "night";

/** A qué hora asoma el sol y a cuál se va: el resto es de la luna. */
const [SUNRISE, SUNSET] = [5.5, 19.5];
const PARTS: readonly (readonly [until: number, part: DayPart])[] = [
  [SUNRISE, "night"],
  [8, "dawn"],
  [17, "day"],
  [SUNSET, "dusk"],
  [24, "night"],
];

export function partOf(hour: number): DayPart {
  return PARTS.find(([until]) => hour < until)?.[1] ?? "night";
}

/** Si a esa hora la isla tiene las luces prendidas: desde el atardecer. */
export const hasLamps = (hour: number): boolean => ["dusk", "night"].includes(partOf(hour));

// ---------- Los colores ----------

export interface SkyPaint {
  sky: string;
  /** El resplandor, en tres aros, de afuera hacia adentro. */
  halos: readonly [string, string, string];
  star: string;
}

const SUN = "#ffd45f", MOON = "#f4efe6";
/** De día el cielo toma el color del evento. */
const DAY_SKIES: Record<AccentId, string> = { orange: "#ffdcc9", green: "#cdeee2", blue: "#cfe2fa", violet: "#ddd2f8", pink: "#fbd2e1", yellow: "#ffe7a8" };

const ISLAND_SKIES: Record<Exclude<DayPart, "day">, SkyPaint> = {
  dawn: { sky: "#fbd0b0", halos: ["#fddcc0", "#fee9d0", "#fff5e0"], star: SUN },
  dusk: { sky: "#6d3f73", halos: ["#a34d6d", "#dc6a4f", "#f59a54"], star: "#ffe09a" },
  night: { sky: "#1c2645", halos: ["#22305a", "#2a3b6b", "#35497d"], star: MOON },
};
/** En el espacio el cielo siempre es oscuro: lo que cambia es de qué lado viene la luz. */
const SPACE_DAY: SkyPaint = { sky: "#1b2f63", halos: ["#26407f", "#3a5aa3", "#6c8ed0"], star: "#fff3cf" };
const ORBIT_SKIES: Record<DayPart, SkyPaint> = {
  dawn: SPACE_DAY,
  day: SPACE_DAY,
  dusk: { sky: "#2c2253", halos: ["#4d2f69", "#8a4068", "#d8694f"], star: "#ffe09a" },
  night: { sky: "#111f45", halos: ["#162852", "#1d3363", "#294279"], star: MOON },
};

export function skyAt({ theme, accent }: Pick<WorldLook, "theme" | "accent">, hour: number): SkyPaint {
  const part = partOf(hour);
  if (theme === "orbit") return ORBIT_SKIES[part];
  return part === "day" ? { sky: DAY_SKIES[accent], halos: ["#ffffff40", "#ffffff66", "#ffffff99"], star: SUN } : ISLAND_SKIES[part];
}

/** Si sobre el cielo de esa hora se escribe con letras claras. */
export const isDarkSky = ({ theme }: Pick<WorldLook, "theme">, hour: number): boolean => theme === "orbit" || hasLamps(hour);

// ---------- El sol y la luna ----------

/** El arco, en el papel de la isla (flat/view.ts). Empieza y termina justo donde el aro tapa medio sol, y al mediodía sube. */
const ARC = { side: 168, low: 78, high: 152 };

export interface Star {
  x: number;
  y: number;
  isMoon: boolean;
}

/** Dónde está el sol a esa hora, o la luna: salen por la izquierda, pasan por atrás del aro y se van por la derecha. */
export function starAt(hour: number): Star {
  const isMoon = hour < SUNRISE || hour >= SUNSET;
  const night = 24 - (SUNSET - SUNRISE);
  const share = isMoon ? ((hour - SUNSET + 24) % 24) / night : (hour - SUNRISE) / (SUNSET - SUNRISE);
  const angle = Math.PI * share;
  return { x: Math.round(-Math.cos(angle) * ARC.side), y: Math.round(-ARC.low - Math.sin(angle) * (ARC.high - ARC.low)), isMoon };
}
