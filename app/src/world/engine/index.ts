// El motor de la isla. Esto es lo único que se importa desde afuera, y siempre con import() adentro de un efecto: pesa, y
// solo lo necesita quien tiene placa de video (World.tsx).
import {
  THEME_IDS,
  type MidnightNotice,
  type OptionalPlaceId,
  type PinTarget,
  type PlaceId,
  type PlaceOptions,
  type Rect,
  type Sight,
  type WorldLook,
  type WorldNews,
  type WorldProps,
  type WorldState,
} from "../types.ts";
import { displayFontReady } from "../display-font.ts";
import type { Option } from "./day/columns.ts";
import { Engine } from "./engine.ts";
import { loadTheme } from "./themes/index.ts";

/** Con qué empieza la isla. Son los datos de World, ya con sus valores por defecto. */
export interface WorldSetup {
  mode: WorldProps["mode"];
  name: string;
  city: string;
  look: WorldLook;
  capacity: number;
  hour: number;
  places: readonly OptionalPlaceId[];
  options: PlaceOptions;
  open: boolean;
  /** Los totales de ahora. Solo en vivo. */
  state: WorldState | null;
  /** La persona pidió menos movimiento, o la pantalla se quedó sin señal: cada cambio se ve ya terminado. */
  still: boolean;
  /** Si se marca lo que todavía se puede sumar. */
  offering: boolean;
  /** La medianoche de fin de año, si ya se acerca o ya pasó. */
  midnight: MidnightNotice | null;
}

/** Lo que la isla avisa. Va todo por una sola vía. */
export type WorldEvent =
  /** Tocaron un lugar, o la marca de uno que falta. */
  | { kind: "place"; id: PlaceId }
  /** Tocaron la isla, pero ningún lugar. */
  | { kind: "ground" }
  /** El ratón se paró en un lugar, o salió. */
  | { kind: "hover"; id: PlaceId | null }
  /** Pasó algo, y ya se vio. */
  | { kind: "news"; news: WorldNews }
  /** Los totales que ya se ven. */
  | { kind: "shown"; state: WorldState }
  /** El resultado de la votación está a la vista, en columnas. Null cuando se va. */
  | { kind: "results"; options: readonly Option[] | null }
  /** En su paseo, la cámara se acercó a un lugar. Null cuando vuelve a la isla entera. */
  | { kind: "closeUp"; place: PlaceId | null }
  /** La máquina no llega (`isSlow`), o perdió la placa, que le puede pasar a cualquiera: conviene volver al dibujo. */
  | { kind: "gaveUp"; isSlow: boolean };

/** Lo que se le puede pedir. */
export interface WorldEngine {
  /** Los lugares que tiene que haber: los que faltan caen y los que sobran se hunden. */
  setPlaces(places: readonly OptionalPlaceId[]): void;
  setOptions(options: PlaceOptions): void;
  /** El nombre, el color y la bandera. El mundo no: para cambiar de mundo se crea otro motor. */
  dress(name: string, look: WorldLook): void;
  setCity(city: string): void;
  setCapacity(capacity: number): void;
  setHour(hour: number): void;
  /** Abre la inscripción: se abre la puerta y la gente que espera se pinta. */
  open(): void;
  /** Llegan totales nuevos. */
  receive(state: WorldState): void;
  /** Mira de cerca un lugar o la bandera. Con null, la isla entera. */
  select(sight: Sight | null): void;
  /** El hueco que dejan los paneles, o null si la isla tiene toda la pantalla. */
  setFrame(frame: Rect | null): void;
  /** Dónde está cada panel: el cartel que cae atrás de uno se apaga. */
  setPanels(panels: readonly Rect[]): void;
  /** Un festejo: papelitos sobre la plaza, y toda la gente salta. */
  celebrate(): void;
  /** La medianoche de fin de año: se le avisa cada vez que cambia de momento. Con null, es una noche como cualquiera. */
  setMidnight(notice: MidnightNotice | null): void;
  /** Pega un elemento de la página a un lugar, a una columna del resultado o arriba del año, para que lo siga. Con null lo suelta. */
  pin(target: PinTarget, element: HTMLElement | null): void;
  setStill(still: boolean): void;
  /** El lienzo cambió de tamaño en la página. */
  resize(): void;
  /** Suelta la placa. Después de esto no se usa más, ni el motor ni su lienzo. */
  close(): void;
}

/** Baja los mundos antes de que hagan falta: el primero que se elija ya está. */
export const loadWorlds = (): Promise<unknown> => Promise.all(THEME_IDS.map(loadTheme));

/**
 * Arma la isla sobre un lienzo y la devuelve lista para mostrar: la placa ya preparó todo, cada lugar está puesto y el primer
 * cuadro está dibujado. Pide un lienzo nuevo cada vez, porque al cerrar se suelta la placa y un lienzo no la vuelve a tomar.
 */
export async function createWorld(
  canvas: HTMLCanvasElement,
  setup: WorldSetup,
  onEvent: (event: WorldEvent) => void,
): Promise<WorldEngine> {
  // El año se escribe con la letra de la app: si la pantalla se abre en plena medianoche, todavía puede estar llegando.
  const [theme] = await Promise.all([loadTheme(setup.look.theme), setup.midnight ? displayFontReady() : null]);
  const engine = new Engine(canvas, theme, setup, onEvent);
  await engine.start();
  return engine;
}
