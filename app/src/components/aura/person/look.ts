// Cómo es cada persona. La misma semilla da siempre la misma, en todas las pantallas: la que se ve al inscribirse es la que cruza la
// puerta y la que queda en la credencial. En Rumbo la semilla es el nombre con el que se inscribió.
//
// Cada letra del nombre decide una sola pieza, por turno: así, mientras se escribe, el personaje se va armando de a poco y no
// cambia entero con cada tecla. No sale de ningún otro dato, y no se parece a nadie a propósito.

export type HairStyle = "short" | "bun" | "long" | "braids" | "hat" | "curls" | "headscarf" | "chullo";

export interface PersonLook {
  skin: string;
  hair: HairStyle;
  /** El del pelo, o el de lo que lleva puesto en la cabeza. */
  hairColor: string;
  top: string;
  bottom: string;
  /** Lo de abajo es pollera. */
  skirt: boolean;
  glasses: boolean;
  wheelchair: boolean;
}

/** De claro a oscuro. */
const SKINS = ["#F0CBA8", "#E8BB93", "#D9A277", "#C58A5E", "#A86D45", "#8A5535", "#6E4128"] as const;

/** Lo que va en la cabeza: peinado o sombrero, con su color. En un festival hay pelo rosado, y acá también. */
const HEADS: readonly (readonly [HairStyle, string])[] = [
  ["curls", "#2B1D15"], ["long", "#3E2718"], ["short", "#1B1410"], ["braids", "#241A20"], ["bun", "#5A3A22"], ["chullo", "#C9543A"],
  ["long", "#E77FA8"], ["hat", "#35455A"], ["curls", "#7A4A26"], ["headscarf", "#086958"], ["short", "#2FB5A8"], ["long", "#1B1410"],
  ["short", "#C4C6C8"], ["hat", "#F5C451"], ["bun", "#C4C6C8"], ["curls", "#7750D0"], ["headscarf", "#E9DCC0"], ["braids", "#5A3A22"],
];

/** Arriba, abajo, y si lo de abajo es pollera. */
const OUTFITS: readonly (readonly [top: string, bottom: string, skirt: boolean])[] = [
  ["#F5C451", "#2B3A52", false], ["#F7F2E8", "#4A5F7D", true], ["#0E8A72", "#22303F", false], ["#C9543A", "#5B6B50", true], ["#3E7CA6", "#7A5B43", false],
  ["#F4A48C", "#2B3A52", false], ["#22303F", "#C9543A", true], ["#8FD3C4", "#4A5F7D", false], ["#7750D0", "#22303F", false], ["#D9A441", "#5B6B50", true],
];

/** Lo que además lleva. Repetido sale más seguido: la mayoría, nada. */
const EXTRAS = ["none", "glasses", "none", "none", "glasses", "none", "wheelchair", "none", "none", "glasses", "none", "none", "none"] as const;

/** Las piezas, en el orden en que se las reparten las letras. */
const PIECES = ["head", "outfit", "skin", "extra"] as const;

/** Las letras de un nombre, sin tildes, mayúsculas ni espacios: "Lía" y "LIA " son la misma persona. */
const lettersOf = (seed: string): string => seed.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Un número que depende solo de las letras que le tocan a esa pieza. */
function draw(letters: string, piece: number): number {
  let hash = 2166136261 + piece * 97;
  for (let i = piece; i < letters.length; i += PIECES.length) hash = Math.imul(hash ^ letters.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return (hash ^ (hash >>> 13)) >>> 0;
}

export function lookOf(seed: string): PersonLook {
  const letters = lettersOf(seed);
  const pick = <Option>(options: readonly Option[], piece: (typeof PIECES)[number]): Option => options[draw(letters, PIECES.indexOf(piece)) % options.length]!;
  const [hair, hairColor] = pick(HEADS, "head");
  const [top, bottom, skirt] = pick(OUTFITS, "outfit");
  const extra = pick(EXTRAS, "extra");
  const wheelchair = extra === "wheelchair";
  // En silla de ruedas, la pollera atraviesa el asiento.
  return { skin: pick(SKINS, "skin"), hair, hairColor, top, bottom, skirt: skirt && !wheelchair, glasses: extra === "glasses", wheelchair };
}

/** El mismo color, en sombra (menos de 1) o más claro. */
export function shade(hex: string, by: number): string {
  const part = (at: number) => Math.min(255, Math.round(parseInt(hex.slice(at, at + 2), 16) * by)).toString(16).padStart(2, "0");
  return `#${part(1)}${part(3)}${part(5)}`;
}
