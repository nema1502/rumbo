// Un dibujo de la página hecho imagen: la isla, el personaje, el marco. Se copia con los colores que tiene puestos en ese momento,
// porque una imagen no tiene hoja de estilos.

/** Lo que la hoja de estilos le puede cambiar a un dibujo. */
const PAINT = [
  "fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
  "opacity", "visibility", "clip-path", "transform", "transform-origin",
] as const;

function writeColors(from: Element, to: Element): void {
  const seen = getComputedStyle(from);
  to.setAttribute("style", PAINT.map((name) => `${name}:${seen.getPropertyValue(name)}`).join(";"));
  for (let i = 0; i < from.children.length; i++) writeColors(from.children[i]!, to.children[i]!);
}

const asDataUrl = (blob: Blob): Promise<string> =>
  new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });

/** Una imagen no puede salir a buscar nada: el logo propio de la bandera va escrito adentro. */
async function packLogos(drawing: SVGSVGElement): Promise<void> {
  for (const logo of drawing.querySelectorAll("image")) {
    const answer = await fetch(logo.href.baseVal).catch(() => null);
    if (answer?.ok) logo.setAttribute("href", await asDataUrl(await answer.blob()));
    else logo.remove();
  }
}

/** Lo que hay que sumarle a la caja de un dibujo que se sale de ella: el resplandor del personaje, las puntas de la rosa. */
export const withMargin = ({ viewBox }: SVGSVGElement, margin: number): DOMRect => {
  const { x, y, width, height } = viewBox.baseVal;
  return new DOMRect(x - margin, y - margin, width + 2 * margin, height + 2 * margin);
};

/** `width`: cuántos puntos de ancho tiene que tener. `box`: qué parte del papel entra; si falta, la suya. */
export async function pictureOf(drawing: SVGSVGElement, width: number, box: DOMRectReadOnly | SVGRect = drawing.viewBox.baseVal): Promise<HTMLImageElement> {
  const copy = drawing.cloneNode(true) as SVGSVGElement;
  writeColors(drawing, copy);
  copy.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
  copy.setAttribute("width", String(Math.round(width)));
  copy.setAttribute("height", String(Math.round((width * box.height) / box.width)));
  await packLogos(copy);
  const image = new Image();
  // Con data: y no con blob: la credencial solo acepta imágenes propias o escritas adentro (img-src 'self' data:).
  image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await image.decode();
  return image;
}
