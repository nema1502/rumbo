// La luz de una hora, para el cielo de cada isla del álbum: a qué parte del día se parece y por dónde anda el sol. Las horas son
// las mismas con las que el motor mueve su luz (world/engine/view/daylight.ts).
import { hourIn } from "../../world/clock.ts";
import { isOn, type EventClock } from "./shelf.ts";

/** La hora que alumbra a un evento, en su lugar: la de ahora si está pasando, y si no, la de su comienzo. */
export function eventHour(event: EventClock, now: number): number {
  return hourIn(isOn(event, now) ? now : Date.parse(event.startsAt), event.timezone);
}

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
