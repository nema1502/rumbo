// El orden del álbum: qué evento va primero y en grande, cuáles vienen después y cuáles ya pasaron.
import { stationCodesExpireAt } from "../../lib/station-code.ts";

export interface EventTimes {
  startsAt: string;
  endsAt: string | null;
}

export interface EventClock extends EventTimes {
  timezone: string;
}

export interface Shelf<Item> {
  /** El que está pasando o, si no, el primero de los que vienen. Null si ya pasaron todos. */
  next: Item | null;
  /** Los otros que también están pasando. */
  also: Item[];
  /** Los que todavía no empezaron, del más cercano al más lejano. */
  later: Item[];
  /** Los que ya pasaron, del más nuevo al más viejo. */
  past: Item[];
}

/** Uno sin hora de final termina cuando vencen los códigos de sus puestos: desde ahí nadie más entra. */
export function isOver(event: EventTimes, now: number): boolean {
  return now >= (event.endsAt ? Date.parse(event.endsAt) : stationCodesExpireAt(event));
}

export const isOn = (event: EventTimes, now: number): boolean => now >= Date.parse(event.startsAt) && !isOver(event, now);

export function shelve<Item>(items: readonly Item[], eventOf: (item: Item) => EventTimes, now: number): Shelf<Item> {
  const startOf = (item: Item) => Date.parse(eventOf(item).startsAt);
  const byStart = [...items].sort((a, b) => startOf(a) - startOf(b));
  const [next = null, ...others] = byStart.filter((item) => !isOver(eventOf(item), now));
  const hasStarted = (item: Item) => isOn(eventOf(item), now);
  return { next, also: others.filter(hasStarted), later: others.filter((item) => !hasStarted(item)), past: byStart.filter((item) => isOver(eventOf(item), now)).reverse() };
}
