// La luz de tu hora: el cielo que toma la credencial según cuándo la leyeron en la puerta. Cada cielo va de afuera hacia adentro.
// Ninguno vale más que otro: llegar de noche es tan lindo como abrir el día.
type Sky = readonly [string, string, string, string, string];

/** Cada uno con la hora hasta la que dura. */
const SKIES: readonly (readonly [until: number, sky: Sky])[] = [
  [9, ["#f9b48f", "#fbc4a0", "#fdd6b4", "#ffe8cc", "#fff4e0"]],
  [12, ["#a9dad9", "#bce4e0", "#cfede7", "#e2f5ef", "#f3fbf7"]],
  [17, ["#f5c451", "#f8d074", "#fadc95", "#fce8b7", "#fff4d8"]],
  [19.5, ["#e8541e", "#f07443", "#f6946b", "#fbb795", "#ffdcc6"]],
  [24, ["#0b1626", "#14294a", "#1f3f6e", "#3563a0", "#6f9fe4"]],
];

/** Antes de las seis todavía es la noche de ayer. */
export function skyAt(hour: number): Sky {
  const night = SKIES.at(-1)![1];
  return hour < 6 ? night : (SKIES.find(([until]) => hour < until)?.[1] ?? night);
}

/** La hora del evento, con decimales, de un instante. */
export function hourIn(timeZone: string, iso: string): number {
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(iso));
  const [hours, minutes] = clock.split(":").map(Number) as [number, number];
  return hours + minutes / 60;
}

/** De día y de noche se escribe con otra tinta. */
export const isDarkSky = (hour: number): boolean => hour >= 17 || hour < 6;
