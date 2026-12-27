// La luz de cada hora, una sola tabla para toda la app: la usan las escenas, el cielo de cada isla del álbum y el de la credencial. Cada
// quien le pone sus colores. Las horas son las mismas con las que el motor mueve su luz (world/engine/view/daylight.ts).
import { hourIn as clockHour } from "../../world/clock.ts";

export type DayPart = "dawn" | "day" | "dusk" | "night";

/** A qué hora asoma el sol y a cuál se va, de 0 a 24: el resto es de la luna. */
export const [SUNRISE, SUNSET] = [5.5, 19.5] as const;

const PARTS: readonly (readonly [until: number, part: DayPart])[] = [
  [SUNRISE, "night"],
  [8, "dawn"],
  [17, "day"],
  [SUNSET, "dusk"],
  [24, "night"],
];

/** Lo usa el final de la credencial (pass/PassFinale.tsx). En lo demás, la hora de un lugar sale de world/clock.ts. */
export const hourIn = (timeZone: string, now: Date): number => clockHour(now.getTime(), timeZone);

export const partOf = (hour: number): DayPart => PARTS.find(([until]) => hour < until)?.[1] ?? "night";
