// La hora de un evento, en su lugar: mueve la luz de la isla y se muestra en la pantalla en vivo.

/** La hora del día en esa zona, de 0 a 24 con decimales: las seis y media de la tarde son 18.5. */
export function hourIn(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "numeric", minute: "numeric" }).formatToParts(instant);
  const read = (type: "hour" | "minute") => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return read("hour") + read("minute") / 60;
}
