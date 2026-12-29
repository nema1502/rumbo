// La feria de prueba de pnpm fair: seis stands inventados con lo que suele vender quien ilustra, y qué compra cada persona.
// Los precios, en centavos de dólar de prueba. El plan sale siempre igual: así dos corridas se pueden comparar.
export const FAIR_NAME = "A test fair, with invented booths and people";

export const BOOTHS = [
  { name: "Luna de Papel", products: [["Sticker", 100], ["Print A4", 850], ["Fanzine", 425], ["Postcard", 150]] },
  { name: "Tinta Brava", products: [["Patch", 300], ["T-shirt", 1290], ["Tote bag", 990]] },
  { name: "Taller Quirquincho", products: [["Keychain", 375], ["Mug", 1150], ["Pin", 250]] },
  { name: "Nube Kantuta", products: [["Washi tape", 280], ["Notebook", 675], ["Sticker sheet", 199]] },
  { name: "Pixel Andino", products: [["Acrylic stand", 1125], ["Print A5", 475], ["Pin", 260]] },
  { name: "Casa Colibrí", products: [["Quick portrait", 1500], ["Bookmark", 120], ["Poster", 1999]] },
];

/** Números que parecen al azar y son siempre los mismos. */
function dice(seed) {
  let state = seed;
  return (sides) => {
    state = (state * 48271) % 2147483647;
    return state % sides;
  };
}

/**
 * `count` ventas: quién compra (0 a people - 1), en qué stand, cuántos de qué, y a veces un monto escrito a mano con sus
 * centavos. Cada persona compra más o menos lo mismo, y todos los stands venden.
 */
export function salesPlan(count, people) {
  const roll = dice(20261227);
  return Array.from({ length: count }, (_, i) => {
    const booth = i < BOOTHS.length ? i : roll(BOOTHS.length);
    const { products } = BOOTHS[booth];
    const picked = [...new Set(Array.from({ length: 1 + roll(2) }, () => roll(products.length)))];
    const lines = picked.map((product) => ({ product, qty: 1 + (products[product][1] < 500 ? roll(3) : 0) }));
    const looseCents = i % 5 === 0 ? 1 + roll(499) : 0;
    const cents = lines.reduce((sum, { product, qty }) => sum + products[product][1] * qty, looseCents);
    return { booth, buyer: i % people, lines, looseCents, cents };
  });
}
