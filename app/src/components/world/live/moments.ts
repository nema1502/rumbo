// Los nombres de los momentos van justo abajo de su marca. Dos cosas que pasaron juntas no entran con todas las letras: ahí va el
// dibujo de cada una, y si ni los dibujos entran, el segundo se corre un poco.

/** Lo que ocupa un nombre con su aire, y lo que ocupa un dibujo, en píxeles. */
const NAME_WIDTH = 78;
const ICON_WIDTH = 32;

export interface MomentName {
  /** Va el dibujo y no el nombre. */
  isTight: boolean;
  /** Cuánto se corre de su marca. */
  aside: number;
}

/** `positions` son los lugares de cada momento en la línea, en píxeles y en orden. */
export function layMoments(positions: readonly number[]): MomentName[] {
  let taken = -Infinity;
  return positions.map((at, i) => {
    const [before = -Infinity, after = Infinity] = [positions[i - 1], positions[i + 1]];
    const isTight = at - before < NAME_WIDTH || after - at < NAME_WIDTH;
    const place = Math.max(at, taken + ICON_WIDTH);
    taken = place;
    return { isTight, aside: Math.round(place - at) };
  });
}
