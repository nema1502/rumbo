// Si no eligió un personaje, la misma semilla da siempre la misma persona en todas las pantallas.
// En Rumbo la semilla es el nombre con el que se inscribió.
//
// Cada letra del nombre decide una sola pieza, por turno: así, mientras se escribe, el personaje se va armando de a poco y no
// cambia entero con cada tecla. No sale de ningún otro dato, y no se parece a nadie a propósito.
//
// Lo único que se lee del nombre es si es claramente de mujer o de varón (reading.ts), para que el pelo y la ropa no confundan. Si no se
// sabe, lleva lo que le queda a cualquiera: rulos, o un sombrero con el pelo a la oreja. El cuerpo es el mismo para todos.
import { readName, type Reading } from "./reading.ts";

export type HairStyle = "short" | "bun" | "long" | "braids" | "hat" | "curls" | "headscarf" | "chullo";

export type Character = {
  skin: number;
  head: number;
  outfit: number;
  glasses: boolean;
  wheelchair: boolean;
  /** 0 negro, 1 color, 2 cromo. */
  finish: number;
};

// El código guarda índices: no reordenar las paletas.
export const characterCounts = { skin: 7, head: 18, outfit: 13, finish: 3 } as const;

export interface PersonLook {
  skin: string;
  hair: HairStyle;
  /** El del pelo, o el de lo que lleva puesto en la cabeza. */
  hairColor: string;
  /** Con sombrero o con gorro, el pelo que asoma abajo. Sin esto, es corto. */
  under: { cut: "ear" | "long" | "braids"; color: string } | null;
  /** Una flor de toborochi en el pelo. */
  flower: boolean;
  /** Pestañas largas y labios con color. */
  lashes: boolean;
  /** Aros dorados. */
  hoops: boolean;
  top: string;
  bottom: string;
  /** Lo de abajo es pollera. */
  skirt: boolean;
  glasses: boolean;
  wheelchair: boolean;
  /** Cuál de las tres figuras le toca en la credencial encendida (Hero.tsx): el abrigo, la capa o la campera. */
  figure: 0 | 1 | 2;
  /** Cuál de las tres caras lleva ahí. */
  face: 0 | 1 | 2;
}

/** De claro a oscuro. */
const SKINS = ["#F0CBA8", "#E8BB93", "#D9A277", "#C58A5E", "#A86D45", "#8A5535", "#6E4128"] as const;

interface Head {
  hair: HairStyle;
  color: string;
  under?: PersonLook["under"];
  flower?: true;
}
const [INK, BROWN] = ["#1B1410", "#3E2718"];

/** Lo que va en la cabeza: peinado o sombrero, con su color. En un festival hay pelo rosado, y acá también. Cuál de las tres listas le
    toca sale de lo que se lee en su nombre. El pañuelo y el chullo dicen de quién es alguien o de dónde viene: no le tocan a nadie por su
    nombre, y los lleva la gente de las fotos de grupo (sponsor/Cast.tsx). */
const HEADS: Readonly<Record<Reading, readonly Head[]>> = {
  f: [
    { hair: "long", color: BROWN, flower: true }, { hair: "curls", color: "#2B1D15" }, { hair: "braids", color: "#241A20", flower: true }, { hair: "bun", color: "#5A3A22" },
    { hair: "long", color: "#E77FA8" }, { hair: "hat", color: "#F5C451", under: { cut: "long", color: "#2B1D15" } }, { hair: "hat", color: "#F5C451", under: { cut: "braids", color: "#5A3A22" } }, { hair: "long", color: INK, flower: true },
    { hair: "bun", color: "#C4C6C8" }, { hair: "braids", color: "#5A3A22", flower: true }, { hair: "curls", color: "#7750D0" }, { hair: "hat", color: "#35455A", under: { cut: "braids", color: "#241A20" } },
    { hair: "long", color: "#C4C6C8" }, { hair: "long", color: "#7A4A26" }, { hair: "curls", color: "#7A4A26", flower: true }, { hair: "bun", color: INK, flower: true },
    { hair: "bun", color: "#E77FA8" },
  ],
  m: [
    { hair: "short", color: INK }, { hair: "hat", color: "#35455A" }, { hair: "curls", color: "#2B1D15" }, { hair: "short", color: BROWN }, { hair: "short", color: "#7750D0" },
    { hair: "short", color: "#2FB5A8" }, { hair: "hat", color: "#F5C451" }, { hair: "short", color: "#C4C6C8" }, { hair: "curls", color: "#7A4A26" }, { hair: "short", color: "#7A4A26" },
    { hair: "curls", color: INK },
  ],
  "": [
    { hair: "curls", color: "#2B1D15" }, { hair: "hat", color: "#35455A", under: { cut: "ear", color: INK } }, { hair: "curls", color: "#7750D0" }, { hair: "hat", color: "#35455A", under: { cut: "ear", color: "#7A4A26" } },
    { hair: "curls", color: "#7A4A26" }, { hair: "hat", color: "#F5C451", under: { cut: "ear", color: BROWN } }, { hair: "curls", color: "#2FB5A8" }, { hair: "curls", color: "#E77FA8" },
  ],
};

/** Arriba, abajo, y si lo de abajo es pollera. */
const OUTFITS: readonly (readonly [top: string, bottom: string, skirt: boolean])[] = [
  ["#F5C451", "#2B3A52", false], ["#F7F2E8", "#4A5F7D", true], ["#0E8A72", "#22303F", false], ["#C9543A", "#5B6B50", true], ["#3E7CA6", "#7A5B43", false],
  ["#F4A48C", "#2B3A52", false], ["#22303F", "#C9543A", true], ["#8FD3C4", "#4A5F7D", false], ["#7750D0", "#22303F", false], ["#D9A441", "#5B6B50", true],
  // Solo a elección. El sombrero amarillo completa la tricolor.
  ["#151515", "#080808", false], ["#FF287F", "#4934FF", true], ["#D52B1E", "#007934", false],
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

/** Lo de la figura en grande sale de todas las letras, con su propia cuenta: así no cambia nada de lo que ya decide cada una. */
function drawAll(letters: string, salt: number): number {
  let hash = 2166136261 + salt;
  for (let i = 0; i < letters.length; i++) hash = Math.imul(hash ^ letters.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return (hash ^ (hash >>> 13)) >>> 0;
}

/** Qué caras puede llevar cada quien (hero/kit.tsx): la del mentón más fino le queda a cualquiera. */
const FACES: Readonly<Record<Reading, readonly PersonLook["face"][]>> = { f: [1], m: [0, 2], "": [1] };

function namedLook(seed: string): PersonLook {
  const letters = lettersOf(seed);
  const reads = readName(seed);
  const pick = <Option,>(options: readonly Option[], piece: (typeof PIECES)[number]): Option => options[draw(letters, PIECES.indexOf(piece)) % options.length]!;
  const { hair, color, under = null, flower = false } = pick(HEADS[reads], "head");
  const [top, bottom, skirt] = pick(OUTFITS.slice(0, 10), "outfit");
  const extra = pick(EXTRAS, "extra");
  const wheelchair = extra === "wheelchair";
  const figure = (drawAll(letters, 389) % 3) as PersonLook["figure"];
  return {
    skin: pick(SKINS, "skin"),
    hair,
    hairColor: color,
    under,
    flower,
    lashes: reads === "f",
    hoops: reads === "f" && drawAll(letters, 233) % 3 > 0,
    top,
    bottom,
    // En silla de ruedas la pollera atraviesa el asiento, y con la campera corta le quita la postura
    skirt: skirt && reads === "f" && !wheelchair && figure !== 2,
    glasses: extra === "glasses",
    wheelchair,
    figure,
    face: FACES[reads][drawAll(letters, 577) % FACES[reads].length]!,
  };
}

// Catálogo estable del editor v1. El nombre no asigna chullos ni pañuelos.
const CHOICES: readonly (readonly [HairStyle, string])[] = [
  ["curls", "#2B1D15"], ["long", "#3E2718"], ["short", "#1B1410"], ["braids", "#241A20"], ["bun", "#5A3A22"], ["chullo", "#C9543A"],
  ["long", "#E77FA8"], ["hat", "#35455A"], ["curls", "#7A4A26"], ["headscarf", "#086958"], ["short", "#2FB5A8"], ["long", "#1B1410"],
  ["short", "#C4C6C8"], ["hat", "#F5C451"], ["bun", "#C4C6C8"], ["curls", "#7750D0"], ["headscarf", "#E9DCC0"], ["braids", "#5A3A22"],
];

export function characterOf(seed: string, finish = 0): Character {
  const look = namedLook(seed);
  // Si el tono nuevo no está en v1, partir del mismo peinado.
  const exact = CHOICES.findIndex(([hair, color]) => hair === look.hair && color === look.hairColor);
  const head = exact < 0 ? CHOICES.findIndex(([hair]) => hair === look.hair) : exact;
  return {
    skin: SKINS.findIndex(color => color === look.skin),
    head,
    outfit: OUTFITS.findIndex(([top, bottom]) => top === look.top && bottom === look.bottom),
    glasses: look.glasses,
    wheelchair: look.wheelchair,
    finish,
  };
}

const validIndex = (index: number, count: number) => Number.isInteger(index) && index >= 0 && index < count;

function validCharacter(c: Character): boolean {
  return validIndex(c.skin, characterCounts.skin) && validIndex(c.head, characterCounts.head)
    && validIndex(c.outfit, characterCounts.outfit) && validIndex(c.finish, characterCounts.finish)
    && typeof c.glasses === "boolean" && typeof c.wheelchair === "boolean";
}

/** 1shoxf: versión 1, piel, cabeza, ropa, extras (1 anteojos, 2 silla) y acabado en base 36. */
export function encodeCharacter(c: Character): string {
  if (!validCharacter(c)) throw new RangeError("Personaje inválido");
  const extras = (c.glasses ? 1 : 0) | (c.wheelchair ? 2 : 0);
  return `1${c.skin.toString(36)}${c.head.toString(36)}${c.outfit.toString(36)}${extras}${c.finish}`;
}

export function decodeCharacter(code: unknown): Character | null {
  if (typeof code !== "string" || !/^1[0-9a-z]{3}[0-3][0-9a-z]$/.test(code)) return null;
  const extras = Number(code[4]);
  const character = {
    skin: parseInt(code[1]!, 36),
    head: parseInt(code[2]!, 36),
    outfit: parseInt(code[3]!, 36),
    glasses: !!(extras & 1),
    wheelchair: !!(extras & 2),
    finish: parseInt(code[5]!, 36),
  };
  return validCharacter(character) ? character : null;
}

export function lookOf(seed: string, code?: string | null): PersonLook {
  const chosen = decodeCharacter(code);
  if (!chosen) return namedLook(seed);
  const { skin, head, outfit, glasses, wheelchair } = chosen;
  const [hair, hairColor] = CHOICES[head]!;
  const [top, bottom, skirt] = OUTFITS[outfit]!;
  // En silla de ruedas, la pollera atraviesa el asiento.
  return {
    skin: SKINS[skin]!, hair, hairColor, top, bottom, skirt: skirt && !wheelchair, glasses, wheelchair,
    under: null, flower: false, lashes: false, hoops: false, figure: 0, face: 1,
  };
}

/** El mismo color, en sombra (menos de 1) o más claro. */
export function shade(hex: string, by: number): string {
  const part = (at: number) => Math.min(255, Math.round(parseInt(hex.slice(at, at + 2), 16) * by)).toString(16).padStart(2, "0");
  return `#${part(1)}${part(3)}${part(5)}`;
}
