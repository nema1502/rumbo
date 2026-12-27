// Los colores de la isla. Los de la marca son los de docs/marca.md; la madera, la arena y las hojas son de acá.

export const INK = "#0F1C2E";
export const NAVY = "#1C3252";
export const SLATE = "#35455A";
export const CREAM = "#FBF6EC";
export const WHITE = "#FFFFFF";
export const STONE = "#C9D0D6";
export const STONE_LIGHT = "#B4BDC6";

export const ORANGE = "#E8541E";
export const YELLOW = "#F5C451";
export const GREEN = "#086958";
export const MINT = "#48D4B9";

export const SAND = "#EBD6A8";
export const WOOD = "#C98E5C";
export const WOOD_DARK = "#8F5B3A";
export const LEAF = "#1F8B70";
export const LEAF_LIGHT = "#3BAA86";

/**
 * El color del evento, en alguno de sus tonos. No es un color fijo: mientras se arma cambia en vivo, y por eso la pieza
 * guarda cuánto lleva y el material pone cuál es (materials.ts).
 */
export interface AccentPaint {
  /** Cuánto del color del evento lleva. Menos de 1 lo oscurece. */
  strength: number;
  /** Cuánto blanco se le suma: lo aclara. */
  white: number;
}

/** Con qué se pinta una pieza: un color fijo, o el del evento. */
export type Paint = string | AccentPaint;

export const ACCENT: AccentPaint = { strength: 1, white: 0 };
export const ACCENT_SOFT: AccentPaint = { strength: 1, white: 0.15 };
export const ACCENT_DEEP: AccentPaint = { strength: 0.76, white: 0 };

/** Los papelitos de festejo. */
export const CONFETTI = [ORANGE, YELLOW, MINT, CREAM] as const;
