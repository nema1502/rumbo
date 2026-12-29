// Un cartel de puntas redondas en un lienzo. El navegador lo sabe hacer desde 2022 (roundRect). En los de antes, como un iPhone 7 o un
// Android 5, pedírselo tumbaba el dibujo entero: ahí el mismo borde se hace punta por punta.
export function roundBox(pen: CanvasPath, x: number, y: number, width: number, height: number, radius: number): void {
  if (typeof pen.roundRect === "function") return pen.roundRect(x, y, width, height, radius);
  const corner = Math.min(radius, width / 2, height / 2);
  const [right, bottom] = [x + width, y + height];
  pen.moveTo(x + corner, y);
  pen.arcTo(right, y, right, bottom, corner);
  pen.arcTo(right, bottom, x, bottom, corner);
  pen.arcTo(x, bottom, x, y, corner);
  pen.arcTo(x, y, right, y, corner);
  pen.closePath();
}
