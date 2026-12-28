// Un texto en relieve: una imagen donde cada punto dice a cuánto está del borde de la letra. Con eso la placa lo estampa con
// su bisel a cualquier tamaño, y el filo sale limpio.

/** Hasta qué distancia del borde se guarda, en px de CSS, contando los dos lados. */
export const RELIEF_RANGE = 16;

/** Lo que sobra alrededor de las cifras, de cada lado. */
export const RELIEF_MARGIN = RELIEF_RANGE / 2 + 1;

const FAR = 1e9;

/** La distancia al punto más cercano, en una fila o una columna: la envolvente de las parábolas (Felzenszwalb y Huttenlocher). */
function sweep(grid: Float64Array, start: number, step: number, length: number, f: Float64Array, v: Uint16Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 0; q < length; q++) f[q] = grid[start + q * step]!;
  for (let q = 1; q < length; q++) {
    let s: number;
    do {
      const r = v[k]!;
      s = (f[q]! - f[r]! + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k]! && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  for (let q = 0, i = 0; q < length; q++) {
    while (z[i + 1]! < q) i++;
    const r = v[i]!;
    grid[start + q * step] = f[r]! + (q - r) * (q - r);
  }
}

function distances(grid: Float64Array, width: number, height: number): void {
  const most = Math.max(width, height);
  const [f, v, z] = [new Float64Array(most), new Uint16Array(most), new Float64Array(most + 1)];
  for (let x = 0; x < width; x++) sweep(grid, x, width, height, f, v, z);
  for (let y = 0; y < height; y++) sweep(grid, y * width, 1, width, f, v, z);
}

export interface Relief {
  picture: ImageData;
  /** Lo que mide, en px de CSS. */
  width: number;
  height: number;
}

/** `font` lleva el tamaño en px de CSS; `density`, cuántos puntos por px. */
export function reliefOf(text: string, weight: number, family: string, px: number, density: number, spacing = -0.045): Relief {
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  const dress = () => {
    pen.font = `${weight} ${px * density}px ${family}`;
    if ("letterSpacing" in pen) pen.letterSpacing = `${spacing * px * density}px`;
  };
  dress();
  const box = pen.measureText(text);
  const [left, right] = [box.actualBoundingBoxLeft, box.actualBoundingBoxRight];
  const [up, down] = [box.actualBoundingBoxAscent, box.actualBoundingBoxDescent];
  const [w, h] = [Math.ceil(left + right + 2 * RELIEF_MARGIN * density), Math.ceil(up + down + 2 * RELIEF_MARGIN * density)];
  canvas.width = w;
  canvas.height = h;
  dress();
  pen.fillText(text, RELIEF_MARGIN * density + left, RELIEF_MARGIN * density + up);

  const picture = pen.getImageData(0, 0, w, h);
  const outside = new Float64Array(w * h);
  const inside = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = picture.data[i * 4 + 3]! / 255;
    outside[i] = a === 0 ? FAR : Math.max(0, 0.5 - a) ** 2;
    inside[i] = a === 1 ? FAR : Math.max(0, a - 0.5) ** 2;
  }
  distances(outside, w, h);
  distances(inside, w, h);
  for (let i = 0; i < w * h; i++) {
    const depth = (Math.sqrt(inside[i]!) - Math.sqrt(outside[i]!)) / density;
    picture.data[i * 4 + 3] = Math.max(1, Math.min(255, Math.round((0.5 + depth / RELIEF_RANGE) * 255)));
  }
  return { picture, width: w / density, height: h / density };
}
