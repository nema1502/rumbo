// Dónde se para cada persona en las fotos de grupo de quien auspicia: la de la gente que se pagó (PaidCrowd.tsx), donde atrás esperan
// las monedas que todavía no son de nadie, y la del informe (report/NightCrowd.tsx). La fila de adelante es la más grande, y cada una
// de las que siguen tiene un lugar más y se ve más lejos. Con tres personas o con cien ocupa casi lo mismo; lo que cambia es cuántas
// filas hay. Acá no se dibuja nada.

// ---------- A cuánta gente se dibuja ----------

/** Con más lugares que estos, cada figura vale por varias personas: más chicas ya no se ven como gente, y al celular le cuesta pintarlas. */
export const MOST_DRAWN = 200;

export interface Figures {
  places: number;
  people: number;
  /** Cuántas personas vale cada figura. Casi siempre, una. */
  each: number;
}

export function figuresFor(people: number, places: number): Figures {
  const each = Math.max(1, Math.ceil(places / MOST_DRAWN));
  const drawnPlaces = Math.max(1, Math.ceil(places / each));
  // Redondeado, pero sin mentir en las puntas: si vino alguien se ve a alguien, y si queda un lugar se ve libre.
  const near = Math.min(drawnPlaces - 1, Math.max(1, Math.round(people / each)));
  return { places: drawnPlaces, people: people <= 0 ? 0 : people >= places ? drawnPlaces : near, each };
}

/** Hasta acá se ven todas las monedas, una por una. */
const ALL_IN_SIGHT = 100;
/** Con un tope más grande y poca gente, dibujarlas todas deja a la gente chiquita: asoman las de adelante, en tandas. Así la foto se
 *  acomoda solo cuando una tanda se está por llenar, y no con cada persona que entra. */
const BATCHES = [40, 70, 100, 150, MOST_DRAWN];

/** Cuántos lugares se ven de una foto que se está llenando, siempre con alguno libre. Si la gente ya no entra en ninguna tanda, todos. */
export function placesInSight(people: number, places: number): number {
  return places <= ALL_IN_SIGHT ? places : Math.min(places, BATCHES.find((batch) => batch >= people * 1.15) ?? places);
}

// ---------- Dónde se para cada quien ----------

export interface Seat {
  /** Su número en la foto: los primeros son los de adelante, que se llenan antes. */
  index: number;
  /** El punto donde apoya la moneda. El 0 de `y` es el piso de la primera fila, y hacia atrás sube: es negativo. */
  x: number;
  y: number;
  /** El ancho de su lugar: de ahí salen el tamaño de la persona y el de la moneda. */
  size: number;
}

export interface Seating {
  /** Las filas, de adelante para atrás. */
  rows: Seat[][];
  /** Cuánto se levanta la foto sobre el piso de la primera fila, con todos los lugares llenos o a medio llenar. */
  height: number;
}

/** El lugar que hay para la foto. */
export interface Room {
  width: number;
  height: number;
  /** Lo más ancho que puede ser un lugar: con dos personas no hace falta que lleguen al techo. */
  most: number;
}

/** La altura de una persona, contada en anchos de su lugar. */
export const TALL = 2.15;
/** Cuánto sube la fila que sigue, en anchos de la de adelante: detrás de gente asoman las cabezas, y las monedas solas van juntas. */
const STEP = { people: 0.86, coins: 0.5 };
/** Entre la última fila con gente y las monedas que quedaron atrás. Con menos, las cabezas las tapan y parece que no hay. */
const CLEAR = 1.95;
/** Cuánto se puede abrir la fila de adelante, en lugares. Más abierta parece que falta gente. */
const LOOSE = 1.5;

/** Cuántos lugares tiene cada fila, de adelante para atrás: cada una, uno o dos más que la anterior. Suman justo `places`. */
export function rowSizes(places: number, rows: number): number[] {
  const steps = (rows * (rows - 1)) / 2;
  const front = Math.ceil((places - steps) / rows);
  const extra = rows * front + steps - places;
  // Lo que sobra se saca de adelante: si se sacara de atrás quedarían dos filas iguales, y una taparía a la otra.
  return Array.from({ length: rows }, (_, row) => front + row - (row < extra ? 1 : 0));
}

function seat(sizes: readonly number[], people: number, { width, most }: Room): Seating {
  let [first, y, height] = [0, 0, 0];
  const rows = sizes.map((places) => {
    const slot = width / places;
    const size = Math.min(slot, most);
    const row = Array.from({ length: places }, (_, i): Seat => ({ index: first + i, x: (i + 0.5) * slot, y, size }));
    const [hasPeople, nextHasPeople] = [first < people, first + places < people];
    height = Math.max(height, (hasPeople ? TALL : 0.2) * size - y);
    y -= size * (nextHasPeople ? STEP.people : hasPeople ? CLEAR : STEP.coins);
    first += places;
    return row;
  });
  return { rows, height };
}

/** Lo más alto que puede llegar esa foto, con cualquier cantidad de gente. */
function tallest(sizes: readonly number[], room: Room): number {
  let people = 0;
  return Math.max(...sizes.map((places) => seat(sizes, (people += places), room).height));
}

/** La foto más grande que entra en ese lugar: tantas filas como quepan. Se elige por lo más alto que puede llegar, y no por la
 *  gente que hay ahora: así, cuando entra alguien más, nadie cambia de tamaño ni de lugar. */
export function seatPeople(places: number, people: number, room: Room): Seating {
  let sizes = rowSizes(places, 1);
  for (let rows = 2; ; rows++) {
    const next = rowSizes(places, rows);
    const front = next[0]!;
    const isTooBig = front < 1 || room.width / front > room.most * LOOSE || tallest(next, room) > room.height;
    if (isTooBig) return { ...seat(sizes, people, room), height: tallest(sizes, room) };
    sizes = next;
  }
}
