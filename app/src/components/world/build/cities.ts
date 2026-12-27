// Las ciudades que se proponen con un toque. La ciudad es texto libre: Rumbo sirve en cualquier lado, y estas son nada más
// que las que más se usan hoy.
const SUGGESTED = ["Santa Cruz", "La Paz", "Cochabamba", "Sucre", "Tarija", "Oruro", "Potosí", "Trinidad", "Cobija"] as const;

const isSame = (a: string, b: string): boolean => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

/** Primero la del último evento de la cuenta, si la hay: quien organiza suele repetir ciudad. */
export function citiesFor(last: string | null): string[] {
  const own = last?.trim();
  return own ? [own, ...SUGGESTED.filter((city) => !isSame(city, own))] : [...SUGGESTED];
}
