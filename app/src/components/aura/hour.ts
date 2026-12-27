// La luz de la hora: la escena de un evento amanece, se hace de día y anochece con la ciudad donde es.
import type { SceneTone } from "./Scene.tsx";

/** Hasta qué hora vale cada luz, de 0 a 24. Al amanecer y al atardecer es la misma: el cielo en aros tibios. */
const LIGHTS: readonly (readonly [until: number, tone: SceneTone])[] = [[5.5, "night"], [8.5, "dawn"], [17, "day"], [19, "dawn"], [24, "night"]];

export const toneAt = (hour: number): SceneTone => LIGHTS.find(([until]) => hour < until)?.[1] ?? "night";

/** La hora de un lugar, de 0 a 24: las 9 y media son 9,5. */
export function hourIn(timeZone: string, now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const read = (type: "hour" | "minute") => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return read("hour") + read("minute") / 60;
}
