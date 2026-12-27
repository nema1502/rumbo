// Qué dibujo le toca a cada cosa que vende un stand: sale de su nombre, como lo escribió quien atiende. Manda la primera palabra que
// se reconoce, y lo que no se reconoce es un paquete con moño: se vende igual.

/** Las palabras de cada cosa, en los dos idiomas, sin tildes ni guiones. */
const WORDS = {
  sticker: "sticker pegatina calcomania",
  print: "print lamina ilustracion illustration grabado foto photo cuadro acuarela",
  keychain: "llavero keychain keyring",
  pin: "pin pines chapa prendedor broche badge",
  zine: "zine fanzine comic manga libro book revista cuento",
  postcard: "postal postales postcard tarjeta card",
  shirt: "polera remera camiseta tshirt shirt canguro hoodie buzo sudadera",
  portrait: "retrato portrait caricatura dibujo drawing comision commission",
  tote: "bolsa bolso tote bag morral mochila",
  patch: "parche patch patches bordado",
  notebook: "libreta cuaderno agenda notebook sketchbook",
  poster: "poster afiche",
  bookmark: "senalador separador marcapaginas bookmark",
  standee: "acrilico acrylic standee figura figure",
  tape: "washi cinta tape",
  cup: "taza tazon mug cafe coffee te tea chocolate api",
  drink: "jugo juice limonada lemonade refresco soda agua water cerveza beer mocochinchi bebida drink",
  food: "saltena empanada tucumana sandwich pizza hamburguesa burger almuerzo lunch comida food anticucho cunape",
  sweet: "torta cupcake muffin brownie alfajor galleta cookie cake helado postre dulce sweet caramelo candy donut",
  plush: "peluche plush amigurumi muneco muneca juguete toy",
  earrings: "aro arete earring collar necklace pulsera bracelet anillo ring",
  cap: "gorra gorro sombrero cap hat chullo beanie",
  plant: "planta plant cactus suculenta succulent flor flores flower maceta",
  ticket: "entrada ticket rifa raffle taller workshop clase class cupon",
};

/** `tag` es un monto escrito a mano: la etiqueta de un precio, sin nada colgado. */
export type ThingId = keyof typeof WORDS | "box" | "tag";

const KNOWN = (Object.keys(WORDS) as (keyof typeof WORDS)[]).flatMap((id) => WORDS[id].split(" ").map((word) => ({ word, id })));
/** Una palabra corta vale entera o en plural, porque empieza muchas otras: "te" no es "tela". Una larga, también como comienzo. */
const SHORT = 4;
const isOne = (written: string, word: string): boolean => written === word || written === `${word}s` || (word.length > SHORT && written.startsWith(word));

export function thingOf(name: string | null): ThingId {
  if (name === null) return "tag";
  const written = name.normalize("NFD").replace(/[\p{M}-]/gu, "").toLowerCase().split(/[^a-z]+/);
  for (const one of written) {
    const found = KNOWN.find(({ word }) => isOne(one, word));
    if (found) return found.id;
  }
  return "box";
}
