// El mundo de un evento, en datos: qué lugares tiene su isla, qué se eligió en cada uno, cómo se ve y qué está pasando.
// Es lo único que comparten quien lo dibuja (engine/ y FlatMap.tsx), quien lo arma (components/world/build), quien lo
// proyecta (components/world/live) y el servidor (server/world). Acá no hay textos ni dibujos, solo la forma.
import type { Phase } from "../lib/medianoche.ts";
import type { TemplateId } from "../server/kit/plantillas.ts";

// ---------- Los lugares ----------

/** Los lugares de la isla, en el orden en que se ofrecen. La puerta está siempre; los demás se ponen y se sacan. */
export const PLACE_IDS = ["gate", "food", "coffee", "shirts", "booths", "raffle", "stage", "vote", "teams", "fountain"] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

/** Los lugares que se ponen y se sacan: todos menos la puerta. */
export type OptionalPlaceId = Exclude<PlaceId, "gate">;

/** Los lugares donde a cada persona se le entrega algo una sola vez. */
export const TABLE_IDS = ["food", "coffee", "shirts"] as const;
export type TableId = (typeof TABLE_IDS)[number];

/** Lo que se puede mirar de cerca: un lugar o, mientras se viste la isla, su bandera. */
export type Sight = PlaceId | "flag";

// ---------- Cómo se ve ----------

/** Los mundos: la isla con playa, y la que flota en el espacio. */
export const THEME_IDS = ["island", "orbit"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/** El color del evento: techos, toldos y banderas. */
export const ACCENT_IDS = ["orange", "green", "blue", "violet", "pink", "yellow"] as const;
export type AccentId = (typeof ACCENT_IDS)[number];

/** El dibujo de la bandera mientras no hay un logo propio. */
export const EMBLEM_IDS = ["compass", "code", "chat", "tools", "megaphone", "spark", "star", "heart"] as const;
export type EmblemId = (typeof EMBLEM_IDS)[number];

export interface WorldLook {
  theme: ThemeId;
  accent: AccentId;
  emblem: EmblemId;
  /** El logo propio: su ruta en esta misma app o, mientras se arma, la imagen misma (data:). Null si va el dibujo. */
  logoUrl: string | null;
}

// ---------- Lo que se elige en cada lugar ----------

export type MealId = "breakfast" | "lunch" | "snack";
export type CrewId = "speaker" | "mentor" | "judge" | "volunteer" | "organizer" | "sponsor";
export type BallotTopic = "project" | "talk" | "topic";

export interface PlaceOptions {
  food: { meals: MealId[]; dinner: "no" | "crew" | "everyone" };
  /** Para cuántas personas alcanza el café, o null si es para todas. */
  coffee: { cap: number | null };
  shirts: { for: "everyone" | "crew"; count: number };
  booths: { count: number };
  raffle: { prizes: number };
  stage: { roles: CrewId[] };
  vote: { topic: BallotTopic };
  /** Cuánto paga el auspicio por cada persona que viene, en dólares de prueba. */
  fountain: { perPerson: number };
}

/** El evento mientras se arma: lo que la persona tocó, sin nada que Rumbo no guarde. */
export interface WorldPlan {
  template: TemplateId;
  name: string;
  /** "AAAA-MM-DDTHH:mm", en la hora del lugar del evento. */
  startsAtLocal: string;
  /** La zona de esa hora: "America/La_Paz". */
  timezone: string;
  city: string;
  venue: string;
  organizer: string;
  capacity: number;
  /** Los lugares puestos, en el orden en que se pusieron. */
  places: OptionalPlaceId[];
  options: PlaceOptions;
  look: WorldLook;
}

// ---------- Lo que está pasando ----------

/** Hasta esta cantidad de gente inscripta, cada muñeco es una persona. */
export const MAX_FIGURES = 300;

/** Los totales de un momento del evento, sin nombres ni identificadores personales. */
export interface WorldState {
  registered: number;
  entered: number;
  /** Solo en vivo: últimas entradas, de la más antigua a la más reciente. Null deja el muñeco de siempre. */
  characters?: readonly (string | null)[];
  /** En qué lugar de esa lista está quien ganó el sorteo, si salió en la pantalla: pasa al frente su muñeco. */
  champion?: number;
  /** Cuánto se entregó en cada mesa. Falta la que el evento no tiene. */
  handed: Partial<Record<TableId, number>>;
  /** Los sellos de la ruta de stands. */
  stamps: number;
  sponsor: WorldSponsor | null;
  vote: WorldVote | null;
  raffle: { eligible: number; frozen: boolean; winner: number | null } | null;
  /** El evento ya terminó. */
  ended: boolean;
}

export interface WorldSponsor {
  perPerson: number;
  deposited: number;
  paid: number;
  returned: number;
  /** Las personas por las que pagó: entró cada una con su credencial en el celular. */
  counted: number;
  closed: boolean;
}

export interface WorldVote {
  /** Con esto se abre su página: /votacion/<id>. */
  id: string;
  /** Lo que se pregunta, como lo escribió quien organiza. */
  question: string;
  status: "ready" | "open" | "closed";
  /** Cuántas personas votaron. Con la votación abierta sube de a varias, para que nadie sepa de quién fue el último. */
  voted: number;
  /** Los votos de cada opción: recién cuando cierra. */
  results: { label: string; votes: number }[] | null;
}

/** Lo que la isla avisa cuando lo termina de mostrar: el cartel y el lector de pantalla dicen lo mismo que se ve. */
export type WorldNews =
  | { kind: "entered" | "counted" | "stamp" | "voted" | TableId; total: number }
  | { kind: "voteOpened" | "voteClosed" | "ended" }
  | { kind: "raffleLocked"; eligible: number }
  | { kind: "raffleWinner"; pass: number }
  | { kind: "sponsorClosed"; returned: number };

// ---------- La medianoche de fin de año ----------

/** Lo que la isla sabe de la medianoche. Está solo mientras hay algo para mostrar: desde diez minutos antes. */
export interface MidnightNotice {
  /** En qué momento va. Con cada uno llega un aviso nuevo. */
  phase: Phase;
  /** El año que se prende. */
  year: number;
  /** Cuántos segundos pasaron desde las doce, en este instante y con decimales. Antes es negativo. */
  since(): number;
}

// ---------- El componente ----------

/** A qué se le pega algo de la página: a un lugar, a una columna del resultado (su número) o al año escrito en luces. */
export type PinTarget = PlaceId | number | "year";

/** Un rectángulo de la pantalla, en píxeles. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorldProps {
  /** Armándolo (la gente espera sin pintar y se ve lo que falta) o en vivo (se mueve solo lo que pasó). */
  mode: "build" | "live";
  name: string;
  /** De qué plantilla salió, o null: en un taller, donde irían las poleras van los kits. */
  template: TemplateId | null;
  /** La ciudad, para el horizonte que se ve atrás. */
  city: string;
  look: WorldLook;
  capacity: number;
  /** La hora del evento, de 0 a 24: mueve la luz del día. */
  hour: number;
  places: readonly OptionalPlaceId[];
  options: PlaceOptions;
  /** Un lugar que hoy se llama de otra manera: la comida, mientras se sirve el almuerzo. */
  names?: Partial<Record<PlaceId, string>>;
  /** Los totales de ahora. Solo en vivo. */
  state?: WorldState;
  /** El hueco que dejan los paneles: ahí se encuadra la isla. Si falta, la pantalla entera. */
  frame?: Rect;
  /** Los paneles que hay encima: un cartel que cae atrás de uno se apaga antes de que lo corten. */
  panels?: readonly Rect[];
  /** Lo que se mira de cerca. */
  selected?: Sight | null;
  /** La inscripción ya abrió: la puerta se abre y la gente se pinta. */
  open?: boolean;
  /** Todo quieto, como está: la pantalla en vivo se quedó sin señal. Con movimiento reducido ya es así. */
  still?: boolean;
  /** Mientras es verdad, se festeja: papelitos, y toda la gente salta. */
  party?: boolean;
  /** La medianoche de fin de año, si este evento la cruza y ya se acerca. */
  midnight?: MidnightNotice | null;
  /** Lo que dice el lector de pantalla del dibujo entero. */
  label: string;
  onPlace?(id: PlaceId): void;
  onNews?(news: WorldNews): void;
  /** Los totales que la isla ya mostró: un número espera a la persona que lo hace subir. Los paneles muestran estos. */
  onShown?(shown: WorldState): void;
  /** Ya se ve como se va a ver: con el motor o, si este equipo no puede con él, con el dibujo. */
  onSettled?(): void;
  /** La cámara se acercó sola a un lugar, o al resultado de la votación. Con null, volvió a la isla entera. */
  onCloseUp?(place: PlaceId | null): void;
}
