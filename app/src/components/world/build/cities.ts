// Las ciudades que se proponen con un toque, y qué hora es en cada una. La ciudad es texto libre: Rumbo sirve en cualquier
// lado, y estas son nada más que las que más se usan hoy.
import { DEFAULT_TIME_ZONE } from "../../../lib/zona.ts";

const SUGGESTED = ["Santa Cruz", "La Paz", "Cochabamba", "Sucre", "Tarija", "Oruro", "Potosí", "Trinidad", "Cobija"] as const;
/** Las que tienen la hora de Bolivia, esté donde esté quien arma. */
const IN_BOLIVIA = [...SUGGESTED, "Santa Cruz de la Sierra", "El Alto"];

const isSame = (a: string, b: string): boolean => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

/** Primero la del último evento de la cuenta, si la hay: quien organiza suele repetir ciudad. */
export function citiesFor(last: string | null): string[] {
  const own = last?.trim();
  return own ? [own, ...SUGGESTED.filter((city) => !isSame(city, own))] : [...SUGGESTED];
}

/** La hora de una ciudad. Si no es de las conocidas vale la del aparato de quien arma, que suele estar ahí. */
export const zoneOf = (city: string, here: string): string => (IN_BOLIVIA.some((known) => isSame(known, city.trim())) ? DEFAULT_TIME_ZONE : here);
