/** Las etiquetas que no se cierran, y los comentarios: no abren nada. */
const ALONE = /^<(?:!|area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)|\/>$/;

/**
 * Lo que se lee en una página de la app, sin las etiquetas y sin lo que es adorno (aria-hidden, como las cifras que ruedan): las
 * comprobaciones buscan ahí lo que vería una persona.
 */
export function pageText(html) {
  const words = [];
  let depth = 0; // Cuántas etiquetas hay abiertas adentro de lo escondido.
  for (const [piece] of html.matchAll(/<[^>]*>|[^<]+/g)) {
    if (!piece.startsWith("<")) {
      if (depth === 0 && piece.trim()) words.push(piece.trim());
    } else if (ALONE.test(piece)) continue;
    else if (depth > 0) depth += piece.startsWith("</") ? -1 : 1;
    else if (piece.includes('aria-hidden="true"')) depth = 1;
  }
  return words.join(" ");
}
