// In English: the one source of the Rumbo mark, a ring with a needle through it. The still logo, the one that dances while you
// wait, the printed pass and every icon (scripts/iconos.mjs) are drawn from here.
//
// La marca, en un solo lugar: el aro del evento, acostado, y la aguja que lo atraviesa. La aguja sos vos, y cada evento al que
// fuiste te deja un aro. No son trazos copiados: se calculan. Así el logo quieto y el que baila son el mismo dibujo, y el aire
// entre la aguja y el aro es un hueco de verdad, que deja ver lo que haya detrás.

/** Todo entra en un cuadrado de este lado. */
export const BOX = 64;

/** La punta es de este naranja siempre: de día, de noche e impresa. En la app es --marca-punta. */
export const TIP_COLOR = "#E8541E";

/** La tinta, para lo que no puede tomar la del tema: la oscura va sobre claro, y la crema sobre oscuro. */
export const INK = "#0F1C2E";
export const CREAM = "#F4EFE6";

/** Cómo se ve el aro desde donde se lo mira. Se mide con la aguja parada; `angle` gira todo al final. */
export interface Pose {
  /** El centro del aro. */
  cx: number;
  cy: number;
  /** La mitad del ancho y del alto del aro, y su grosor a los costados y adelante. */
  rx: number;
  ry: number;
  side: number;
  front: number;
  /** Del centro a la punta de la aguja, del centro a la cola, y la mitad de su ancho. */
  tip: number;
  tail: number;
  half: number;
  /** El aire entre la aguja y el aro. */
  gap: number;
  /** Grados hacia la derecha. */
  angle: number;
}

/** El logo: el aro acostado, con la aguja que lo atraviesa de lado a lado. */
export const ARO: Pose = { cx: 32, cy: 33.3, rx: 29, ry: 19.14, side: 8.6, front: 7.5, tip: 37.8, tail: 34.4, half: 9, gap: 2.1, angle: 35 };

/** El mismo aro visto de frente. La aguja queda entera adentro y solo sale la punta: se lee hasta en 16 píxeles. */
export const FIRME: Pose = { cx: 32, cy: 34.3, rx: 27.5, ry: 27.5, side: 7.7, front: 7.7, tip: 39.2, tail: 16.4, half: 7.8, gap: 2.1, angle: 35 };

/** A este tamaño o menos, en píxeles, el aro acostado se empasta y va Firme. */
export const SMALL_UP_TO = 24;
export const poseFor = (size: number): Pose => (size <= SMALL_UP_TO ? FIRME : ARO);

/**
 * Cuánto entra la cola de la aguja debajo de la punta, que se pinta después. Tocándose justo en el borde, entre los dos colores
 * asomaría un hilo del fondo: en chico no se nota, y en un ícono de 512 sí.
 */
export const OVERLAP = 0.8;

/** Los trazos de una pose, listos para el `d` de un path. */
export interface Drawing {
  /** El aro y lo que se ve de la aguja sin la punta. Va del color del texto. */
  ink: string;
  /** La punta. Va siempre en TIP_COLOR. */
  tip: string;
  /** Todo junto, para cuando hay una sola tinta: la aguja va en una pieza, sin el hilo que quedaría entre los dos colores. */
  single: string;
}

type Point = [x: number, y: number];

/** Dónde cruza un óvalo de mitades `a` y `b` la recta que pasa por un punto con esa dirección: primero arriba, después abajo. */
function crossings([x, y]: Point, [dx, dy]: Point, a: number, b: number): [Point, Point] {
  const p = (dx / a) ** 2 + (dy / b) ** 2;
  const q = (x * dx) / a ** 2 + (y * dy) / b ** 2;
  const root = Math.sqrt(Math.max(0, q ** 2 - p * ((x / a) ** 2 + (y / b) ** 2 - 1)));
  const at = (t: number): Point => [x + t * dx, y + t * dy];
  const [one, other] = [at((-q - root) / p), at((-q + root) / p)];
  return one[1] < other[1] ? [one, other] : [other, one];
}

/**
 * Dibuja una pose. Es simétrica respecto de la aguja: se calcula el lado derecho, y el izquierdo es su espejo. Quieta alcanza
 * con dos decimales; en movimiento van cuatro, o el aro tiembla cuando la punta apenas lo toca.
 */
export function draw(pose: Pose, decimals = 2): Drawing {
  const { cx, cy, rx, ry, tip, tail, half, gap, angle } = pose;
  const num = (value: number) => String(Number(value.toFixed(decimals)) || 0);
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const at = (x: number, y: number) => `${num(cx + x * cos - y * sin)} ${num(cy + x * sin + y * cos)}`;
  const right = ([x, y]: Point) => at(x, y);
  const left = ([x, y]: Point) => at(-x, y);
  /** `flags` son las dos de un arco en SVG: si va por el camino largo, y si gira como el reloj. */
  const arc = (a: number, b: number, flags: `${0 | 1} ${0 | 1}`, to: string) => `A${num(a)} ${num(b)} ${a === b ? 0 : num(angle)} ${flags} ${to}`;
  const oval = (a: number, b: number, clockwise: 0 | 1) => `M${at(a, 0)}${arc(a, b, `1 ${clockwise}`, at(-a, 0))}${arc(a, b, `1 ${clockwise}`, at(a, 0))}Z`;

  // El borde de la punta, corrido hacia afuera lo que mide el aire: por ahí se corta el aro.
  const slant = Math.hypot(half, tip);
  const slope: Point = [half, tip];
  const edge: Point = [(gap * tip) / slant, -tip - (gap * half) / slant];
  const [ix, iy] = [rx - pose.side, ry - pose.front];
  const [outer] = crossings(edge, slope, rx, ry);
  const [inner, low] = crossings(edge, slope, ix, iy);

  // El hueco del aro, de izquierda a derecha por adelante. Con el aro casi de canto, también le hace lugar a la base de la punta.
  const corner: Point = [edge[0] + ((gap - edge[1]) * half) / tip, gap];
  const hole = low[1] < gap ? `${arc(ix, iy, "0 0", left(low))}L${left(corner)}L${right(corner)}L${right(low)}${arc(ix, iy, "0 0", right(inner))}` : arc(ix, iy, "1 0", right(inner));

  // La punta corta el aro y sale; o lo muerde por adentro; o, si apunta a quien mira, ni lo toca.
  const touches = ([x]: Point) => x > 0.01;
  let ring = `${oval(rx, ry, 1)}${oval(ix, iy, 0)}`;
  if (touches(outer)) ring = `M${right(outer)}${arc(rx, ry, "1 1", left(outer))}L${left(inner)}${hole}Z`;
  else if (touches(inner)) ring = `${oval(rx, ry, 1)}M${at(0, -tip - (gap * slant) / half)}L${left(inner)}${hole}Z`;

  // De la mitad de atrás de la aguja se ve lo que queda en el hueco del aro y lo que asoma del otro lado.
  const back = (a: number, b: number) => crossings([half, 0], [-half, tail], a, b)[1];
  const [bx, by] = [ix - gap, iy - gap];
  let behind = "";
  if (by > 0) behind = tail <= by ? `L${at(0, tail)}` : `L${right(back(bx, by))}${arc(bx, by, "0 1", left(back(bx, by)))}`;
  const out = back(rx + gap, ry + gap);
  const end = tail > ry + gap ? `M${left(out)}${arc(rx + gap, ry + gap, "0 0", right(out))}L${at(0, tail)}Z` : "";

  const [from, to] = [at(-half, 0), at(half, 0)];
  const point = `M${from}L${at(0, -tip)}L${to}`;
  const lift = half * (1 - OVERLAP / tip);
  const tailPiece = behind && `M${at(-lift, -OVERLAP)}L${at(lift, -OVERLAP)}L${to}${behind}L${from}Z`;
  return { ink: `${ring}${tailPiece}${end}`, tip: `${point}Z`, single: `${ring}${point}${behind}Z${end}` };
}

/** La marca como texto SVG, para lo que no es React: la credencial impresa, el video, los archivos sueltos. */
export function markSvg(pose: Pose, ink: string): string {
  const drawing = draw(pose);
  return `<path d="${drawing.ink}" fill="${ink}"/><path d="${drawing.tip}" fill="${TIP_COLOR}"/>`;
}

// Desde qué altura se mira: la misma con la que la app mira la isla de cada evento. Por eso, de lejos, son lo mismo.
const EYE_SIN = 0.66;
const EYE_COS = Math.sqrt(1 - EYE_SIN ** 2);

/** Cómo está parada la aguja en el logo quieto: cuántos grados se inclina, y hacia dónde. */
export const REST = { tilt: 26.1, turn: 11.8 };

/** La marca con la aguja inclinada `tilt` grados y caída hacia `turn`. Con los de REST, es el logo. */
export function tilted(tilt: number, turn: number): Pose {
  const [t, r] = [(tilt * Math.PI) / 180, (turn * Math.PI) / 180];
  const [x, up, away] = [Math.sin(t) * Math.cos(r), Math.cos(t), Math.sin(t) * Math.sin(r)];
  const y = up * EYE_COS - away * EYE_SIN;
  /** Cuánto mira el aro hacia nosotros: 1 es de frente, 0 es de canto. */
  const facing = up * EYE_SIN + away * EYE_COS;
  const length = Math.hypot(x, y);
  const ry = ARO.rx * facing;
  return { ...ARO, ry, front: Math.min(ARO.side * facing ** 0.329, ry * 0.62), tip: 50.3 * length, tail: 45.8 * length, angle: (Math.atan2(x, y) * 180) / Math.PI };
}
