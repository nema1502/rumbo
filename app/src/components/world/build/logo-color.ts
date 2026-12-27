// De qué color es un logo, dicho con uno de los seis que puede llevar una isla: al subirlo, la isla entera se tiñe con la marca
// de quien organiza. Se cuenta por tono: el blanco, el negro y los grises no dicen nada.
import type { AccentId } from "../../../world/types.ts";

/** Hasta qué tono llega cada color, en grados: 0 es rojo, 120 verde y 240 azul. El rojo va con el naranja. */
const HUES: readonly (readonly [until: number, accent: AccentId])[] = [
  [28, "orange"],
  [70, "yellow"],
  [190, "green"],
  [238, "blue"],
  [292, "violet"],
  [345, "pink"],
  [360, "orange"],
];

/** Menos color que esto es un gris, y menos luz, un negro. */
const MIN_SATURATION = 0.25;
const MIN_VALUE = 0.18;
/** Menos de esta parte del logo con color es una mancha: no alcanza para teñir una isla. */
const MIN_SHARE = 0.02;

interface Hue {
  /** En grados. */
  degrees: number;
  /** Cuánto color tiene, de 0 a 1. */
  strength: number;
}

/** Null si no es de ningún color. */
function hueOf(red: number, green: number, blue: number): Hue | null {
  const most = Math.max(red, green, blue);
  const spread = most - Math.min(red, green, blue);
  if (most / 255 < MIN_VALUE || spread / most < MIN_SATURATION) return null;
  const sixth = most === red ? ((green - blue) / spread + 6) % 6 : most === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return { degrees: sixth * 60, strength: spread / most };
}

const accentFor = (degrees: number): AccentId => HUES.find(([until]) => degrees <= until)![1];

/** El color de la isla más parecido al que más hay en la imagen. `pixels` va de a cuatro: rojo, verde, azul y opacidad. */
export function accentOf(pixels: Uint8ClampedArray): AccentId | null {
  const votes = new Map<AccentId, number>();
  let visible = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3]! / 255;
    visible += alpha;
    const hue = alpha > 0 ? hueOf(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) : null;
    if (!hue) continue;
    const accent = accentFor(hue.degrees);
    votes.set(accent, (votes.get(accent) ?? 0) + hue.strength * alpha);
  }
  const [winner] = [...votes].sort(([, a], [, b]) => b - a);
  return winner && winner[1] >= visible * MIN_SHARE ? winner[0] : null;
}
