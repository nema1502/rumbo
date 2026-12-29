// En vivo se usa el personaje elegido. Para el resto se sortea como siempre.
import { decodeCharacter, wear } from "../../../components/scene/person/character.ts";
import { strawOf } from "../../../components/scene/person/look.ts";
import { GREEN } from "../kit/palette.ts";
import { between, pick, type Random } from "../kit/random.ts";

export type HairStyle = "short" | "bun" | "long" | "cap" | "braids" | "hat" | "curls" | "headscarf" | "chullo";

/** Estos no son pelo: el color es el de lo que lleva puesto. */
const HEADWEAR: readonly HairStyle[] = ["cap", "hat", "headscarf", "chullo"];
/** Los que se sortean: el que está dos veces sale el doble, y la gorra queda para el equipo. El pañuelo y el gorro de lana dicen de quién es
 * alguien o de dónde viene: los lleva quien los eligió, y a nadie le tocan. */
const COMMON_STYLES = ["short", "short", "bun", "long", "long", "braids", "hat", "curls", "curls"] as const;

const TOPS = [
  "#3E7CA6", "#F5C451", "#48D4B9", "#F7F2E8", "#4A5F7D", "#FF9265", "#0E8A72",
  "#C9D0D6", "#D9A441", "#8FD3C4", "#C9543A", "#F4A48C", "#6F87A8",
] as const;
const BOTTOMS = ["#2B3A52", "#4A5F7D", "#7A5B43", "#22303F", "#8A95A3", "#5B6B50"] as const;
const SKINS = ["#8A5535", "#A86D45", "#C58A5E", "#D9A277", "#E8BB93", "#6E4128", "#F0CBA8"] as const;
const HAIRS = ["#1B1410", "#2B1D15", "#3E2718", "#241A20", "#5A3A22", "#4A2C1A", "#7A4A26"] as const;
const GREY_HAIR = "#C4C6C8";
const HATS = ["#E8541E", "#086958", "#C9543A", "#35455A", "#F5C451", "#E9DCC0"] as const;
const BACKPACKS = ["#8F5B3A", "#35455A", "#C9543A", "#0E8A72"] as const;

export interface Look {
  character?: string;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  top: string;
  bottom: string;
  skirt: boolean;
  glasses: boolean;
  backpack: string | null;
  wheelchair: boolean;
  /** Cuánto mide y cuánto ocupa, comparado con el promedio. */
  height: number;
  girth: number;
}

export function chosenLook(look: Look, code: string): Look {
  const own = decodeCharacter(code);
  if (!own) return look;
  const worn = wear(own);
  // De la cinta para acá no se ve: el sombrero es del color de su palma, como en su credencial
  return { ...look, ...worn, ...(worn.hair === "hat" && { hairColor: strawOf(worn.hairColor) }), character: code, backpack: null };
}

const chance = (probability: number, random: Random): boolean => random() < probability;

export function randomLook(random: Random = Math.random): Look {
  const hair = pick(COMMON_STYLES, random);
  const naturalHair = chance(0.13, random) ? GREY_HAIR : pick(HAIRS, random);
  const wheelchair = chance(0.02, random);
  return {
    skin: pick(SKINS, random),
    hair,
    hairColor: HEADWEAR.includes(hair) ? pick(HATS, random) : naturalHair,
    top: pick(TOPS, random),
    bottom: pick(BOTTOMS, random),
    // En silla de ruedas, la falda y la mochila atraviesan el asiento.
    skirt: !wheelchair && chance(0.24, random),
    glasses: chance(0.2, random),
    backpack: !wheelchair && chance(0.22, random) ? pick(BACKPACKS, random) : null,
    wheelchair,
    height: between(0.88, 1.1, random),
    girth: between(0.92, 1.14, random),
  };
}

/** Quien atiende: polera verde y la gorra del color del evento. Se lo reconoce de lejos. */
export const crewLook = (accent: string, random: Random = Math.random): Look => ({
  ...randomLook(random),
  hair: "cap",
  hairColor: accent,
  top: GREEN,
  skirt: false,
  backpack: null,
  wheelchair: false,
});

/** Antes de que alguien se inscriba, su lugar es un muñeco de madera sin pintar. */
export const BARE_WOOD = "#E6CFA6";
export const BARE_WOOD_DARK = "#D2B585";
export const SHOES = "#22303F";
