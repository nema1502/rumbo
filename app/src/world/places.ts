// El catálogo de lugares de la isla: dónde va cada uno y qué se puede elegir ahí. Lo leen quien dibuja (FlatMap.tsx y
// engine/), quien arma (components/world/build) y el servidor cuando revisa lo que le llega. Acá no hay textos: sus
// claves salen del lugar, por convención (placeKey), y viven en i18n/mundo.ts.
import type { IconName } from "./icon-paths.ts";
import type { BallotTopic, CrewId, MealId, PlaceId, PlaceOptions, ThemeId } from "./types.ts";

// ---------- Lo que se puede elegir ----------

export const MEAL_IDS: readonly MealId[] = ["breakfast", "lunch", "snack"];
export const DINNER_IDS: readonly PlaceOptions["food"]["dinner"][] = ["no", "crew", "everyone"];
/** Para cuántas personas alcanza el café. Null es para todas. */
export const COFFEE_CAPS: readonly (number | null)[] = [null, 100, 50];
export const SHIRTS_FOR: readonly PlaceOptions["shirts"]["for"][] = ["everyone", "crew"];
export const RAFFLE_PRIZES: readonly number[] = [1, 3, 5];
export const CREW_IDS: readonly CrewId[] = ["speaker", "mentor", "judge", "volunteer", "organizer", "sponsor"];
export const BALLOT_TOPICS: readonly BallotTopic[] = ["project", "talk", "topic"];

export interface Range {
  min: number;
  max: number;
  step: number;
}
export const SHIRTS_RANGE: Range = { min: 10, max: 300, step: 10 };
export const BOOTHS_RANGE: Range = { min: 2, max: 6, step: 1 };

/** Una ficha que se toca. No guarda nada: dice si está puesta y devuelve las opciones como quedan al tocarla. */
export interface Chip {
  /** El final de su clave de texto: "lunch" en mundo.lugar.food.meals.lunch. */
  id: string;
  isOn(options: PlaceOptions): boolean;
  tap(options: PlaceOptions): PlaceOptions;
}

interface ChoiceBase {
  /** El campo que llena, y la clave de su pregunta: "meals" en mundo.lugar.food.meals. */
  field: string;
  /** Cuándo se pregunta. Si falta, siempre. */
  when?(options: PlaceOptions): boolean;
}

/** Fichas: se elige una, o todas las que se quiera. */
export interface ChipsChoice extends ChoiceBase {
  kind: "one" | "many";
  chips: readonly Chip[];
}

interface NumberChoice extends ChoiceBase {
  read(options: PlaceOptions): number;
  write(options: PlaceOptions, value: number): PlaceOptions;
}

/** Un número con más y menos. */
export interface CountChoice extends NumberChoice, Range {
  kind: "count";
}

/** Un monto en dólares de prueba. Los que se ofrecen dependen de cuánta gente entra (amountsFor). */
export interface AmountChoice extends NumberChoice {
  kind: "amount";
}

export type Choice = ChipsChoice | CountChoice | AmountChoice;

/** Cómo se lee y cómo se cambia un campo de las opciones, sin tocar los demás. */
interface Field<V> {
  id: string;
  read(options: PlaceOptions): V;
  write(options: PlaceOptions, value: V): PlaceOptions;
}

function field<P extends keyof PlaceOptions, F extends keyof PlaceOptions[P] & string>(place: P, id: F): Field<PlaceOptions[P][F]> {
  return {
    id,
    read: (options) => options[place][id],
    write: (options, value) => ({ ...options, [place]: { ...options[place], [id]: value } }),
  };
}

/** En una clave de texto no entra un null: "para todas las personas" se llama everyone, como en lo demás. */
const chipId = (value: string | number | null): string => (value === null ? "everyone" : String(value));

function one<V extends string | number | null>({ id, read, write }: Field<V>, values: readonly V[]): ChipsChoice {
  return {
    kind: "one",
    field: id,
    chips: values.map((value) => ({
      id: chipId(value),
      isOn: (options) => read(options) === value,
      tap: (options) => write(options, value),
    })),
  };
}

function many<V extends string>({ id, read, write }: Field<V[]>, values: readonly V[]): ChipsChoice {
  return {
    kind: "many",
    field: id,
    chips: values.map((value) => ({
      id: value,
      isOn: (options) => read(options).includes(value),
      // Se rearma desde la lista entera: el orden queda siempre el mismo, se toque en el orden que se toque.
      tap: (options) => write(options, values.filter((other) => read(options).includes(other) !== (other === value))),
    })),
  };
}

function count({ id, read, write }: Field<number>, range: Range, when?: ChoiceBase["when"]): CountChoice {
  return { kind: "count", field: id, read, write, when, ...range };
}

function amount({ id, read, write }: Field<number>): AmountChoice {
  return { kind: "amount", field: id, read, write };
}

// ---------- Los lugares ----------

export interface Place {
  /** En grados desde el centro de la isla: 0 es el frente, hacia quien mira, y 90 la derecha. */
  angle: number;
  /** A cuánto está del centro, en unidades de la isla: una persona mide 1. */
  distance: number;
  /** La altura de lo que hay ahí, en las mismas unidades: arriba va su cartel. */
  height: number;
  /** Si además de su frase tiene una nota con lo que conviene saber (mundo.lugar.<lugar>.nota). */
  note: boolean;
  choices: readonly Choice[];
}

/** Los ángulos están elegidos para que ningún lugar tape a otro, con la isla entera o a medio armar. */
export const PLACES: Record<PlaceId, Place> = {
  gate: { angle: 0, distance: 9.6, height: 3.9, note: true, choices: [] },
  food: {
    angle: 42,
    distance: 8.5,
    height: 3.6,
    note: false,
    choices: [many(field("food", "meals"), MEAL_IDS), one(field("food", "dinner"), DINNER_IDS)],
  },
  coffee: { angle: 82, distance: 8.3, height: 3.2, note: false, choices: [one(field("coffee", "cap"), COFFEE_CAPS)] },
  shirts: {
    angle: -80,
    distance: 8.3,
    height: 3.2,
    note: false,
    choices: [
      one(field("shirts", "for"), SHIRTS_FOR),
      // Las de quienes ayudan no se cuentan: hay una para cada quien.
      count(field("shirts", "count"), SHIRTS_RANGE, (options) => options.shirts.for === "everyone"),
    ],
  },
  booths: { angle: -41, distance: 8.6, height: 2.8, note: true, choices: [count(field("booths", "count"), BOOTHS_RANGE)] },
  raffle: { angle: 119, distance: 8.4, height: 3.3, note: true, choices: [one(field("raffle", "prizes"), RAFFLE_PRIZES)] },
  stage: { angle: 163, distance: 8.9, height: 4.2, note: false, choices: [many(field("stage", "roles"), CREW_IDS)] },
  vote: { angle: -157, distance: 9.9, height: 5.4, note: true, choices: [one(field("vote", "topic"), BALLOT_TOPICS)] },
  teams: { angle: -119, distance: 8.4, height: 2.6, note: false, choices: [] },
  fountain: { angle: 0, distance: 0, height: 3.4, note: true, choices: [amount(field("fountain", "perPerson"))] },
};

/** El dibujo de línea de un lugar. Donde se vota, en la isla hay un faro y en el espacio, un observatorio. */
export const placeIcon = (id: PlaceId, theme: ThemeId): IconName => (id === "vote" && theme === "orbit" ? "observatory" : id);

/** El punto de la isla donde está un lugar: x hacia la derecha y z hacia quien mira. */
export function placePoint(id: PlaceId): { x: number; z: number } {
  const { angle, distance } = PLACES[id];
  const radians = (angle * Math.PI) / 180;
  return { x: Math.sin(radians) * distance, z: Math.cos(radians) * distance };
}

/** Lo que ya viene elegido en cada lugar cuando se lo pone. Cada tipo de evento cambia lo suyo encima (templates.ts). */
export const DEFAULT_OPTIONS: Readonly<PlaceOptions> = {
  food: { meals: ["lunch"], dinner: "no" },
  coffee: { cap: null },
  shirts: { for: "everyone", count: 60 },
  booths: { count: 3 },
  raffle: { prizes: 1 },
  stage: { roles: ["speaker", "volunteer", "organizer"] },
  vote: { topic: "project" },
  fountain: { perPerson: 0.5 },
};

// ---------- Los textos ----------

/**
 * La clave de un texto de un lugar en i18n/mundo.ts: placeKey("food", "nombre") es el nombre de la comida;
 * placeKey("food", "meals"), la pregunta de las comidas, y placeKey("food", "meals", "lunch"), la ficha del almuerzo.
 * Todo lugar tiene "nombre", "corto" y "frase"; "nota", los que la llevan (Place.note).
 */
export function placeKey(id: PlaceId, ...path: string[]): string {
  return ["mundo.lugar", id, ...path].join(".");
}

// ---------- El monto del auspicio ----------

/** Lo más que puede poner un auspicio en la red de prueba, en dólares. Es el tope del servidor (MAX_POOL_USDC). */
export const SPONSOR_LIMIT = 100;
const AMOUNTS = [0.1, 0.2, 0.25, 0.5, 1, 2];
/** Cuántos montos se ofrecen: más que tres ya hay que leerlos. */
const AMOUNTS_SHOWN = 3;
/** El monto que se propone no pasa de un dólar por persona, aunque el tope alcance para más. */
const SUGGESTED_MAX = 1;

/** Los montos por persona que se ofrecen: con todos los lugares llenos, ninguno pasa el tope. */
export function amountsFor(capacity: number): number[] {
  // En centavos: 0,1 por 1000 en decimales da un poquito más de 100.
  const fits = AMOUNTS.filter((perPerson) => Math.round(perPerson * 100) * capacity <= SPONSOR_LIMIT * 100);
  return fits.length > 0 ? fits.slice(-AMOUNTS_SHOWN) : AMOUNTS.slice(0, 1);
}

/** El monto que ya viene puesto: el más alto de los que se ofrecen, sin pasar de un dólar. */
export function suggestedAmount(capacity: number): number {
  const amounts = amountsFor(capacity);
  return amounts.filter((perPerson) => perPerson <= SUGGESTED_MAX).at(-1) ?? AMOUNTS[0]!;
}
