// Por dónde va el sendero: dónde se para cada lugar del camino y cuánto hay que andar hasta él. Con pocas paradas es una
// fila; con más, el sendero llega al borde, da la vuelta y sigue por abajo, como en un juego de mesa. Son solo cuentas:
// lo dibuja PathGround.tsx.

export interface Point {
  x: number;
  y: number;
}

/** El ancho del tablero, en las medidas de su dibujo. El alto sale de cuántas filas hagan falta (Track.height). */
export const BOARD_WIDTH = 400;
/** Con más de cuatro por fila, en un celular los nombres se encimarían. */
const MOST_IN_A_ROW = 4;

/** Del borde de arriba al piso de la primera fila: lo que mide el lugar más alto, el faro. */
const FIRST_ROW = 80;
const ROW_GAP = 116;
/** Debajo de la última fila va el nombre de cada lugar. */
const LAST_ROW_ROOM = 50;

/** Dónde empieza el sendero: afuera del dibujo, porque se llega de la calle. */
const START = -20;
/** Hasta dónde sigue después de la última parada, y desde dónde se llega a la primera. */
const LAST_STEPS = 34;
/** El mástil va corrido del medio de su lugar: la tela cae hacia la derecha. */
const FLAG_SHIFT = 30;
/** La vuelta: la última columna se corre para dejarle lugar, y hasta dónde llega. */
const TURN = { lastColumn: 322, edge: 382, radius: 26 };

export interface Track {
  height: number;
  stops: Point[];
  /** Cuánto se anda hasta cada parada. */
  reach: number[];
  length: number;
  /** El sendero entero, para el `d` de un path. */
  line: string;
  /** Dónde va plantada la bandera del evento: al final, si la última fila quedó con un lugar libre. */
  flag: Point | null;
}

export function trackFor(count: number): Track {
  return count <= MOST_IN_A_ROW ? oneRow(count) : twoRows(count);
}

function oneRow(count: number): Track {
  const pitch = BOARD_WIDTH / count;
  const stops = Array.from({ length: count }, (_, i) => ({ x: pitch * (i + 0.5), y: FIRST_ROW }));
  const end = stops.at(-1)!.x + LAST_STEPS;
  return {
    height: FIRST_ROW + LAST_ROW_ROOM,
    stops,
    reach: stops.map(({ x }) => x - START),
    length: end - START,
    line: `M${START} ${FIRST_ROW}H${end}`,
    flag: null,
  };
}

function twoRows(count: number): Track {
  const columns = Math.ceil(count / 2);
  const { lastColumn, edge, radius } = TURN;
  const secondRow = FIRST_ROW + ROW_GAP;
  // La primera columna guarda del borde lo mismo que la mitad de lo que hay entre una y otra.
  const pitch = lastColumn / (columns - 0.5);
  const columnX = (column: number) => lastColumn - pitch * (columns - 1 - column);

  const quarterTurn = (Math.PI / 2) * radius;
  const toTurn = edge - radius - START;
  const turn = 2 * quarterTurn + (ROW_GAP - 2 * radius);

  const stops: Point[] = [];
  const reach: number[] = [];
  for (let i = 0; i < count; i++) {
    const isBack = i >= columns;
    const x = columnX(isBack ? 2 * columns - 1 - i : i);
    stops.push({ x, y: isBack ? secondRow : FIRST_ROW });
    reach.push(isBack ? toTurn + turn + (edge - radius - x) : x - START);
  }
  const hasRoom = count < 2 * columns;
  const end = hasRoom ? columnX(0) - FLAG_SHIFT : stops.at(-1)!.x - LAST_STEPS;
  const corner = `A${radius} ${radius} 0 0 1`;
  return {
    height: secondRow + LAST_ROW_ROOM,
    stops,
    reach,
    length: reach.at(-1)! + stops.at(-1)!.x - end,
    line: `M${START} ${FIRST_ROW}H${edge - radius}${corner} ${edge} ${FIRST_ROW + radius}V${secondRow - radius}${corner} ${edge - radius} ${secondRow}H${end}`,
    flag: hasRoom ? { x: end, y: secondRow } : null,
  };
}

/** Dónde está quien ya visitó las primeras `walked` paradas: a mitad de camino de la que sigue o, sin ninguna más, al final. */
export function standingAfter({ stops, reach }: Track, walked: number): Point & { reach: number } {
  const from = stops[walked - 1];
  const to = stops[walked];
  if (!from) return { x: stops[0]!.x - LAST_STEPS, y: stops[0]!.y, reach: reach[0]! - LAST_STEPS };
  if (!to) return { x: from.x + (from.y > FIRST_ROW ? -LAST_STEPS : LAST_STEPS), y: from.y, reach: reach[walked - 1]! + LAST_STEPS };
  const middle = { y: (from.y + to.y) / 2, reach: (reach[walked - 1]! + reach[walked]!) / 2 };
  // De una fila a la otra se va por el borde.
  return { x: from.y === to.y ? (from.x + to.x) / 2 : TURN.edge, ...middle };
}
