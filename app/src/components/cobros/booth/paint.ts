// De qué color es el toldo de un stand: sale de su nombre, así es el mismo en su caja, en el celular de quien le compra, en el
// comprobante y en el panel de quien organiza.

/** Los colores de las cosas y de los toldos. Son los de pegatinas.css, y van también acá porque la barra del navegador no sabe de variables. */
export const PAINTS = ["#e8541e", "#f5c451", "#086958", "#ffb99b", "#35507c", "#8fd9c4"] as const;

export function paintOf(name: string): number {
  let sum = 7;
  for (const letter of name.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")) sum = (sum * 31 + letter.codePointAt(0)!) % 1_000_003;
  return sum % PAINTS.length;
}
