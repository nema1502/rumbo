// Por dónde va el sendero: dónde se para cada lugar del camino y cuánto hay que andar hasta él. Con pocas paradas es una
// fila; con más, el sendero llega al borde, da la vuelta y sigue por abajo, como en un juego de mesa. Son solo cuentas:
// lo dibuja PathGround.tsx.

export interface Point {
  x: number;
  y: number;
}

export interface Track {
  height: number;
  stops: Point[];
  /** Cuánto se anda hasta cada parada. */
  reach: number[];
  length: number;
  /** El sendero entero, para el `d` de un path. */
  line: string;
  /** Dónde va plantada la bandera del evento: al final, si a la segunda fila le sobró un lugar. */
  flag: Point | null;
}

/** El ancho del tablero, en las medidas de su dibujo. El alto sale de cuántas filas hagan falta. */
export const BOARD_WIDTH = 400;
/** Con más de cuatro por fila, en un celular los nombres se encimarían. */
const MOST_IN_A_ROW = 4;

/** El piso de cada fila. Sobre la primera entra el lugar más alto, el faro, y debajo de cada una, los nombres. */
const FIRST_ROW = 80;
const SECOND_ROW = 196;
const ROOM_FOR_NAMES = 50;

/** Dónde empieza el sendero: afuera del dibujo, porque se llega de la calle. */
const START = -20;
/** Cuánto camino hay antes de la primera parada y después de la última. */
const LAST_STEPS = 34;
/** El mástil va corrido del medio de su lugar: la tela cae hacia la derecha. */
const FLAG_SHIFT = 30;

export function trackFor(count: number): Track {
  return count <= MOST_IN_A_ROW ? oneRow(count) : twoRows(count);
}

function oneRow(count: number): Track {
  const pitch = BOARD_WIDTH / count;
  const stops = Array.from({ length: count }, (_, i) => ({ x: pitch * (i + 0.5), y: FIRST_ROW }));
  const end = stops.at(-1)!.x + LAST_STEPS;
  return {
    height: FIRST_ROW + ROOM_FOR_NAMES,
    stops,
    reach: stops.map(({ x }) => x - START),
    length: end - START,
    line: `M${START} ${FIRST_ROW}H${end}`,
    flag: null,
  };
}

/** La vuelta de una fila a la otra. La última columna se corre para dejarle lugar. */
const TURN = { lastColumn: 322, edge: 382, radius: 26 };
/** Desde donde empieza a doblar, y cuánto se anda hasta volver a ese mismo lugar, ya en la fila de abajo. */
const TURN_FROM = TURN.edge - TURN.radius;
const TURN_LENGTH = Math.PI * TURN.radius + (SECOND_ROW - FIRST_ROW - 2 * TURN.radius);

function twoRows(count: number): Track {
  const columns = Math.ceil(count / 2);
  // La primera columna guarda del borde lo mismo que la mitad de lo que hay entre una y otra.
  const pitch = TURN.lastColumn / (columns - 0.5);
  const columnX = (column: number) => pitch * (column + 0.5);
  const stops = Array.from({ length: count }, (_, i) =>
    i < columns ? { x: columnX(i), y: FIRST_ROW } : { x: columnX(2 * columns - 1 - i), y: SECOND_ROW },
  );
  const reachOf = ({ x, y }: Point) => (y === FIRST_ROW ? x - START : TURN_FROM - START + TURN_LENGTH + (TURN_FROM - x));

  const hasSpare = count < 2 * columns;
  const end = { x: hasSpare ? columnX(0) - FLAG_SHIFT : stops.at(-1)!.x - LAST_STEPS, y: SECOND_ROW };
  const bend = `A${TURN.radius} ${TURN.radius} 0 0 1`;
  return {
    height: SECOND_ROW + ROOM_FOR_NAMES,
    stops,
    reach: stops.map(reachOf),
    length: reachOf(end),
    line: [
      `M${START} ${FIRST_ROW}H${TURN_FROM}`,
      `${bend} ${TURN.edge} ${FIRST_ROW + TURN.radius}V${SECOND_ROW - TURN.radius}`,
      `${bend} ${TURN_FROM} ${SECOND_ROW}H${end.x}`,
    ].join(""),
    flag: hasSpare ? end : null,
  };
}

/** Dónde está quien ya visitó las primeras `walked` paradas, y cuánto anduvo: va a mitad de camino de la que sigue. */
export function standingAfter({ stops, reach }: Track, walked: number): Point & { reach: number } {
  const [from, to] = [stops[walked - 1], stops[walked]];
  if (!from) return { x: stops[0]!.x - LAST_STEPS, y: FIRST_ROW, reach: reach[0]! - LAST_STEPS };
  const isBack = from.y === SECOND_ROW;
  if (!to) return { x: from.x + (isBack ? -LAST_STEPS : LAST_STEPS), y: from.y, reach: reach[walked - 1]! + LAST_STEPS };
  return {
    // De una fila a la otra se va por el borde.
    x: from.y === to.y ? (from.x + to.x) / 2 : TURN.edge,
    y: (from.y + to.y) / 2,
    reach: (reach[walked - 1]! + reach[walked]!) / 2,
  };
}
