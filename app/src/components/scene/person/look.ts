// Quién es cada persona. Si armó su personaje, es el que eligió (character.ts). Si no, sale de su nombre: la misma semilla da siempre la
// misma persona, en todas las pantallas. En Rumbo la semilla es el nombre con el que se inscribió.
//
// Cada letra del nombre decide una sola pieza, por turno: así, mientras se escribe, el personaje se va armando de a poco y no
// cambia entero con cada tecla. No sale de ningún otro dato, y no se parece a nadie a propósito.
//
// Lo único que se lee del nombre es si es claramente de mujer o de varón (reading.ts), para que el pelo y la ropa no confundan. Si no se
// sabe, lleva lo que le queda a cualquiera: rulos, o un sombrero con el pelo a la oreja. El cuerpo es el mismo para todos.
import { OUTFITS, SKINS, characterFrom, decodeCharacter, wear, type Character } from "./character.ts";
import { readName, type Reading } from "./reading.ts";

export { decodeCharacter, encodeCharacter, withoutFinish, type Character } from "./character.ts";

export type HairStyle = "short" | "bun" | "long" | "braids" | "hat" | "curls" | "headscarf" | "chullo";

export interface PersonLook {
  skin: string;
  hair: HairStyle;
  /** El del pelo, o el de lo que lleva puesto en la cabeza. */
  hairColor: string;
  /** Con sombrero o con gorro, el pelo que asoma abajo. Sin esto, es corto. */
  under: { cut: "ear" | "long" | "braids"; color: string } | null;
  /** De qué color es ese pelo corto, si lo eligió. */
  brim?: string;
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
  /** Eligió su ropa: en esa figura, el color le llega también al forro. */
  vivid?: true;
}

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
const HEADS_FOR: Readonly<Record<Reading, readonly Head[]>> = {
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

/** Las que reparte el nombre. Las demás son solo a elección. */
const NAMED_OUTFITS = OUTFITS.slice(0, 10);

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
  const { hair, color, under = null, flower = false } = pick(HEADS_FOR[reads], "head");
  const [top, bottom, skirt] = pick(NAMED_OUTFITS, "outfit");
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

/** El personaje de quien no armó ninguno: el de su nombre, pieza por pieza. Con esto empieza a cambiarlo. */
export const characterOf = (seed: string, finish = 0): Character => characterFrom(namedLook(seed), finish);

export function lookOf(seed: string, code?: string | null): PersonLook {
  const chosen = decodeCharacter(code);
  return chosen ? wear(chosen) : namedLook(seed);
}

/**
 * El dado: otra persona, de las que le podrían tocar por su nombre, y nunca la misma. La silla de ruedas y el acabado no salen de un dado:
 * quedan como están. `roll` da un número al azar, menor que el que le piden.
 */
export function rollCharacter(seed: string, now: Character, roll: (count: number) => number): Character {
  const named = readName(seed);
  // Lo que eligió manda sobre lo que se lee en su nombre: si se sacó las pestañas, el dado no se las vuelve a poner
  const reads: Reading = now.lashes ? "f" : named === "f" ? "" : named;
  const other = <Option,>(options: readonly Option[], isNow: (option: Option) => boolean): Option => {
    const rest = options.filter((option) => !isNow(option));
    return rest[roll(rest.length)]!;
  };
  const before = wear(now);
  const heads = reads ? HEADS_FOR[reads] : [...HEADS_FOR.m, ...HEADS_FOR[""], ...HEADS_FOR.f.map(({ hair, color, under }): Head => ({ hair, color, under }))];
  const { hair, color, under = null, flower = false } = other(heads, (head) => head.hair === before.hair && head.color === before.hairColor);
  const [top, bottom, skirt] = other(OUTFITS, (outfit) => outfit === OUTFITS[now.outfit]);
  const figure = other([0, 1, 2] as const, (option) => option === now.figure);
  const look: PersonLook = {
    skin: SKINS[roll(SKINS.length)]!,
    hair,
    hairColor: color,
    under,
    flower,
    lashes: reads === "f",
    hoops: reads === "f" ? roll(3) > 0 : now.hoops,
    top,
    bottom,
    skirt: skirt && reads === "f" && !now.wheelchair && figure !== 2,
    glasses: roll(4) === 3,
    wheelchair: now.wheelchair,
    figure,
    face: FACES[reads][roll(FACES[reads].length)]!,
    ...(roll(2) === 1 && { vivid: true }),
  };
  return characterFrom(look, now.finish);
}

/** La palma del sombrero de saó. */
export const PALM = "#DCC391";
/** De qué color se ve un sombrero: de palma, porque el que lleva es el de la cinta. El dorado es dorado entero. */
export const strawOf = (color: string): string => (color === "#F5C451" ? color : PALM);

/** El mismo color, en sombra (menos de 1) o más claro. */
export function shade(hex: string, by: number): string {
  const part = (at: number) => Math.min(255, Math.round(parseInt(hex.slice(at, at + 2), 16) * by)).toString(16).padStart(2, "0");
  return `#${part(1)}${part(3)}${part(5)}`;
}
