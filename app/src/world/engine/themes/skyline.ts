// Qué se ve a lo lejos según la ciudad del evento. La ciudad es texto libre: las de Bolivia tienen lo suyo y cualquier
// otra, un pueblito. No depende del dibujo, así se puede probar sola.

export type Skyline = "trees" | "snowPeaks" | "hills" | "whiteTower" | "redMountain" | "town";

/** Por una parte del nombre, sin tildes ni mayúsculas: vale "Santa Cruz", "santa cruz de la sierra" y "Potosí, Bolivia". */
const BY_CITY: readonly (readonly [part: string, skyline: Skyline])[] = [
  ["santa cruz", "trees"],
  ["trinidad", "trees"],
  ["cobija", "trees"],
  ["la paz", "snowPeaks"],
  ["el alto", "snowPeaks"],
  ["oruro", "snowPeaks"],
  ["cochabamba", "hills"],
  ["tarija", "hills"],
  ["sucre", "whiteTower"],
  ["potosi", "redMountain"],
];

/** Letras sin tilde, en minúscula y con un solo espacio entre palabras. */
const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export function skylineOf(city: string): Skyline {
  const name = plain(city);
  return BY_CITY.find(([part]) => name.includes(part))?.[1] ?? "town";
}
