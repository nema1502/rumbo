// Dónde va cada foco del año escrito en luces. Las cifras salen de la tipografía de la app: se escriben en un lienzo que no se ve,
// y va un foco en cada lugar que quedó pintado. Lo usan el motor y el dibujo.

/** El alto de las cifras en el lienzo, y cada cuánto va un foco, en partes de ese alto. */
const PIXELS = 240;
export const APART = 0.058;

/** Un foco del año, en altos de cifra y desde el medio del cartel, y de qué cifra es. */
export interface Dot {
  x: number;
  y: number;
  digit: number;
}

export interface Lettering {
  dots: Dot[];
  /** Cuánto mide de ancho, en altos de cifra. */
  width: number;
}

/** Escribe el año y pone los focos. `font` es la letra en ese tamaño. */
export function letter(year: number, font: (size: number) => string): Lettering {
  const text = String(year);
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const size = PIXELS * 1.42;
  context.font = font(size);
  const widths = [...text].map((digit) => context.measureText(digit).width + PIXELS * 0.045);
  const { width, height } = Object.assign(context.canvas, { width: Math.ceil(widths.reduce((sum, w) => sum + w, 0)), height: Math.ceil(PIXELS * 1.2) });
  context.font = font(size);
  context.textBaseline = "alphabetic";
  let left = 0;
  const starts = [...text].map((digit, i) => {
    context.fillText(digit, left + PIXELS * 0.0225, PIXELS * 1.1);
    const start = left;
    left += widths[i]!;
    return start;
  });
  const { data } = context.getImageData(0, 0, width, height);
  const isPainted = (x: number, y: number) => (data[(Math.round(y) * width + Math.round(x)) * 4 + 3] ?? 0) > 150;
  const step = PIXELS * APART;
  const dots: Dot[] = [];
  // En panal: una fila corrida medio paso, y los focos quedan parejos en las curvas.
  for (let row = 0; row * step * 0.866 < height; row++) {
    for (let x = row % 2 === 0 ? 0 : step / 2; x < width; x += step) {
      const y = row * step * 0.866;
      if (isPainted(x, y)) dots.push({ x: (x - width / 2) / PIXELS, y: (PIXELS * 0.6 - y) / PIXELS, digit: starts.filter((start) => x >= start).length - 1 });
    }
  }
  return { dots, width: width / PIXELS };
}
