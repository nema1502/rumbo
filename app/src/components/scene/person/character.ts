// El personaje que cada quien arma a su gusto: las piezas que se eligen, y el código corto con que se guarda (server/personaje.ts).
//
// El código dice a la persona entera, sin su nombre. Por eso tocar una pieza no mueve las demás, y la pared, que no recibe nombres, la
// dibuja igual que su credencial. Quien no armó nada no tiene código: su dibujo sale de su nombre (look.ts).
//
// Las listas guardan posiciones: lo nuevo va al final, y nada se reordena.
import type { HairStyle, PersonLook } from "./look.ts";

/** De claro a oscuro. */
export const SKINS = ["#F0CBA8", "#E8BB93", "#D9A277", "#C58A5E", "#A86D45", "#8A5535", "#6E4128"] as const;

/** Arriba, abajo, y si a quien le toca por su nombre le puede tocar con pollera. */
export const OUTFITS: readonly (readonly [top: string, bottom: string, skirt: boolean])[] = [
  ["#F5C451", "#2B3A52", false], ["#F7F2E8", "#4A5F7D", true], ["#0E8A72", "#22303F", false], ["#C9543A", "#5B6B50", true], ["#3E7CA6", "#7A5B43", false],
  ["#F4A48C", "#2B3A52", false], ["#22303F", "#C9543A", true], ["#8FD3C4", "#4A5F7D", false], ["#7750D0", "#22303F", false], ["#D9A441", "#5B6B50", true],
  // Solo a elección. El sombrero amarillo completa la tricolor.
  ["#151515", "#080808", false], ["#FF287F", "#4934FF", true], ["#D52B1E", "#007934", false],
];

type Cut = NonNullable<PersonLook["under"]>["cut"];
/** Lo que va en la cabeza, sin su color: el peinado, o lo que lleva puesto y el pelo que le asoma. Un sombrero solo va con el pelo corto. */
export const HEADS: readonly (readonly [hair: HairStyle, under?: Cut])[] = [
  ["short"], ["curls"], ["long"], ["bun"], ["braids"], ["hat"], ["hat", "ear"], ["hat", "long"], ["hat", "braids"], ["headscarf"], ["chullo"],
];
/** Los que el dado no da: dicen de quién es alguien, o de dónde viene. Los elige quien los lleva. */
const OWN_CHOICE: readonly HairStyle[] = ["headscarf", "chullo"];
export const isOwnChoice = (head: number): boolean => OWN_CHOICE.includes(HEADS[head]![0]);

/** Los del pelo. Los primeros se parecen mucho entre ellos: a la vista se ofrecen los de HAIR_TURNS. */
export const HAIR_COLORS = ["#1B1410", "#241A20", "#2B1D15", "#3E2718", "#5A3A22", "#7A4A26", "#C4C6C8", "#E77FA8", "#7750D0", "#2FB5A8", "#DDB062", "#B4532A"] as const;
/** Los de lo que se lleva puesto: la cinta del sombrero, la tela del pañuelo, la lana del chullo. */
export const CLOTH_COLORS = ["#F5C451", "#35455A", "#086958", "#E9DCC0", "#C9543A", "#151515", "#7750D0"] as const;
/** El pelo corto que asoma debajo de un sombrero, si nadie dice otro. */
const USUAL_HAIR = 3;

export const FINISH_COUNT = 3;

export interface Character {
  skin: number;
  head: number;
  /** El color de su pelo, y el de lo que lleva puesto. Se guardan los dos: al sacarse el sombrero, vuelve su pelo. */
  hair: number;
  cloth: number;
  outfit: number;
  figure: PersonLook["figure"];
  face: PersonLook["face"];
  glasses: boolean;
  wheelchair: boolean;
  flower: boolean;
  /** Pestañas largas y labios con color. */
  lashes: boolean;
  hoops: boolean;
  /** Lo de abajo es pollera. */
  skirt: boolean;
  /** La ropa la eligió: en la figura grande su color llega también al forro. La que toca por el nombre va con el forro de siempre. */
  vivid: boolean;
  /** El acabado de la credencial: 0 negra, 1 del color del evento, 2 de cromo. */
  finish: number;
}

const isCovered = (hair: HairStyle): boolean => hair === "hat" || hair === "headscarf" || hair === "chullo";

/** Cómo se ve ese personaje. Sentada no lleva pollera: atraviesa el asiento. */
export function wear({ skin, head, hair: own, cloth, outfit, figure, face, glasses, wheelchair, flower, lashes, hoops, skirt, vivid }: Character): PersonLook {
  const [hair, cut] = HEADS[head]!;
  const [top, bottom] = OUTFITS[outfit]!;
  const color = HAIR_COLORS[own]!;
  return {
    skin: SKINS[skin]!,
    hair,
    hairColor: isCovered(hair) ? CLOTH_COLORS[cloth]! : color,
    under: cut ? { cut, color } : null,
    ...(hair === "hat" && !cut && own !== USUAL_HAIR && { brim: color }),
    flower,
    lashes,
    hoops,
    top,
    bottom,
    skirt: skirt && !wheelchair,
    glasses,
    wheelchair,
    figure,
    face,
    ...(vivid && { vivid }),
  };
}

/** El personaje que se ve así: el camino de vuelta de `wear`, para empezar desde quien le tocó por su nombre. */
export function characterFrom(look: PersonLook, finish = 0): Character {
  const { hair, under, figure, face, glasses, wheelchair, flower, lashes, hoops, skirt } = look;
  const covered = isCovered(hair);
  const color = under?.color ?? look.brim ?? (covered ? HAIR_COLORS[USUAL_HAIR] : look.hairColor);
  return {
    skin: SKINS.findIndex((tone) => tone === look.skin),
    head: HEADS.findIndex(([style, cut]) => style === hair && cut === under?.cut),
    hair: HAIR_COLORS.findIndex((tone) => tone === color),
    cloth: covered ? CLOTH_COLORS.findIndex((tone) => tone === look.hairColor) : 0,
    outfit: OUTFITS.findIndex(([top, bottom]) => top === look.top && bottom === look.bottom),
    figure, face, glasses, wheelchair, flower, lashes, hoops, skirt,
    vivid: look.vivid === true,
    finish,
  };
}

// ---------- El código ----------

/** Los detalles van juntos en una letra, y lo de la ropa en otra. */
const EXTRAS = ["glasses", "wheelchair", "flower", "lashes", "hoops"] as const;
const CLOTHES = ["skirt", "vivid"] as const;
/** Cuánto puede valer cada letra. */
const LIMITS = [SKINS.length, HEADS.length, HAIR_COLORS.length, CLOTH_COLORS.length, OUTFITS.length, 9, 2 ** EXTRAS.length, 2 ** CLOTHES.length, FINISH_COUNT] as const;

const packed = (character: Character, names: readonly (keyof Character)[]): number => names.reduce((sum, name, i) => sum + (character[name] ? 2 ** i : 0), 0);
const isOn = (sum: number, i: number): boolean => Math.floor(sum / 2 ** i) % 2 === 1;

/** Diez letras: la versión, la piel, la cabeza, el pelo, lo que lleva puesto, la ropa, la figura con su cara, los detalles, si es pollera y de quién es la elección, y el acabado. */
export function encodeCharacter(character: Character): string {
  const { skin, head, hair, cloth, outfit, figure, face, finish } = character;
  const letters = [skin, head, hair, cloth, outfit, figure * 3 + face, packed(character, EXTRAS), packed(character, CLOTHES), finish];
  const isWhole = [figure, face].every((part) => part === 0 || part === 1 || part === 2) && [...EXTRAS, ...CLOTHES].every((name) => typeof character[name] === "boolean");
  if (!isWhole || !letters.every((value, i) => Number.isInteger(value) && value >= 0 && value < LIMITS[i]!)) throw new RangeError("Personaje inválido");
  return `2${letters.map((value) => value.toString(36)).join("")}`;
}

/** Null si no es un código, si está roto o si es de otra versión: entonces se dibuja por su nombre. */
export function decodeCharacter(code: unknown): Character | null {
  if (typeof code !== "string" || !/^2[0-9a-z]{9}$/.test(code)) return null;
  const letters = [...code.slice(1)].map((letter) => parseInt(letter, 36));
  if (!letters.every((value, i) => value < LIMITS[i]!)) return null;
  const [skin, head, hair, cloth, outfit, body, extras, clothes, finish] = letters as [number, number, number, number, number, number, number, number, number];
  const [glasses, wheelchair, flower, lashes, hoops] = EXTRAS.map((_, i) => isOn(extras, i)) as [boolean, boolean, boolean, boolean, boolean];
  return {
    skin, head, hair, cloth, outfit,
    figure: Math.floor(body / 3) as Character["figure"],
    face: (body % 3) as Character["face"],
    glasses, wheelchair, flower, lashes, hoops,
    skirt: isOn(clothes, 0),
    vivid: isOn(clothes, 1),
    finish,
  };
}

/** El mismo personaje sin decir qué acabado eligió: a la pared no le hace falta. */
export const withoutFinish = (code: string): string => `${code.slice(0, -1)}0`;

// ---------- El color de lo que lleva en la cabeza ----------

/** De un toque al que sigue: negro, castaño, claro, rubio, cobrizo, gris, rosado, violeta y turquesa. */
const HAIR_TURNS = [0, 3, 5, 10, 11, 6, 7, 8, 9] as const;
/** En la palma del sombrero el crema no se nota. */
const CLOTH_TURNS: Partial<Record<HairStyle, readonly number[]>> = { hat: [0, 1, 2, 4, 5], headscarf: [2, 3, 4, 6, 0, 1, 5], chullo: [4, 1, 2, 6, 0, 5] };

/** De qué es el color que se ve en esa cabeza: del pelo, o de lo que la cubre. */
export const paintOf = ({ head }: Pick<Character, "head">): "hair" | "cloth" => (isCovered(HEADS[head]![0]) && !HEADS[head]![1] ? "cloth" : "hair");
export const colorOn = (character: Character): string => (paintOf(character) === "hair" ? HAIR_COLORS[character.hair]! : CLOTH_COLORS[character.cloth]!);

/** Con otra cabeza. Lo que se pone encima llega de su color de siempre, y el pelo de abajo sigue siendo el suyo. */
export function withHead(character: Character, head: number): Character {
  const [before, after] = [HEADS[character.head]![0], HEADS[head]![0]];
  const [cloth] = CLOTH_TURNS[after] ?? [];
  return { ...character, head, ...(cloth !== undefined && before !== after && { cloth }) };
}

/** El color que sigue. */
export function recolored(character: Character): Character {
  const piece = paintOf(character);
  const turns = piece === "hair" ? HAIR_TURNS : CLOTH_TURNS[HEADS[character.head]![0]]!;
  const at = (turns as readonly number[]).indexOf(character[piece]);
  return { ...character, [piece]: turns[(at + 1) % turns.length]! };
}
