// Lo que se dicen el celular de quien auspicia y el servidor. Sin la librería de Stellar: lo usa también lo que se dibuja antes de
// que haya algo para firmar.

/** Va escrita acá y no la dice el servidor: este celular no firma nada para otra red. */
export const TESTNET = "Test SDF Network ; September 2015";

/** El trato: lo que la pantalla muestra antes de poner la plata, y lo único que el celular firma. */
export interface Deal {
  network: string;
  /** El contrato de la puerta del evento. */
  gate: string;
  /** El contrato que guarda la plata. */
  pool: string;
  asset: { code: string; issuer: string };
  /** En USDC, como texto: "1", "1.5". */
  perPerson: string;
  maxPeople: number;
  advance: string;
  /** Cuándo deja de contar la puerta, en segundos. */
  closesAt: number;
}

/** Desde y hasta qué hora cuenta lo que lee un celular, en segundos. Su llave, en base64url. */
export interface KeyTerm {
  key: string;
  from: number;
  until: number;
}

/**
 * Lo que el servidor le da a firmar al celular:
 *   money     que su cuenta acepte USDC y lo reciba
 *   station   abrir su puesto en la puerta
 *   phone     que un celular cuente en ese puesto, o deje de contar
 *   deposit   poner la plata en el contrato
 * La primera es una transacción de la cuenta; las otras, autorizaciones para una sola llamada a un contrato. Las dos en XDR.
 */
export type SignRequest =
  | { step: "money"; network: string; transaction: string }
  | { step: "station" | "deposit"; network: string; entry: string }
  | { step: "phone"; network: string; entry: string; term: KeyTerm; counts: boolean };

/** Lo que vuelve: la firma, en base64url. La llave no viaja nunca. `key` es el celular, en `phone`. */
export interface Signed {
  step: SignRequest["step"];
  signature: string;
  key?: string;
}

/** Lo que manda el celular con cada pedido: su cuenta, la prueba de que es suya (ownership.ts) y la llave con la que lee. */
export interface SponsorCaller {
  account: string;
  proof: string;
  reader: string;
}

/**
 * Por qué no se pudo:
 *   closed      el evento terminó, el enlace ya no vale o no hay evento de práctica
 *   taken       otro celular ya tomó ese enlace
 *   changed     quien organiza cambió los montos con la página abierta: hay que volver a verlos
 *   too_many    esta conexión, o esta cuenta, pidió demasiadas veces. full_today: se terminaron los juegos de hoy
 *   busy        otra pestaña está en eso
 *   signature   la firma no es de esa cuenta
 *   not_read    esa lectura no tiene la firma de este celular
 *   organizer   la cuenta de quien organiza no puede cobrar
 *   usdc        no se consiguió el USDC de prueba
 *   network     la red de prueba no contestó
 */
export type SponsorError = "closed" | "taken" | "changed" | "too_many" | "full_today" | "busy" | "signature" | "not_read" | "organizer" | "usdc" | "network" | "bad_request";

/** Lo que contesta el servidor a cada paso. */
export interface SponsorAnswer<State> {
  /** Cómo quedó, también si algo falló. Null: este celular todavía no empezó. */
  state: State | null;
  deal: Deal | null;
  /** Lo que falta firmar. */
  sign: SignRequest[];
  /** La hora del servidor, en milisegundos. */
  now: number;
  error?: SponsorError;
}

/** Las transacciones de cada paso, para abrirlas en un explorador. */
export type SponsorTxs = Partial<Record<"account" | "money" | "station" | "phone" | "deposit" | "back", string>>;

// ---------- El juego ----------

/** Una persona que llega a la puerta. Es inventada, y su celular es una llave del servidor. */
export interface Arrival {
  person: number;
  name: string;
  /** Lo que muestra su celular, un código por cada ventana de veinte segundos, desde `window`. */
  codes: string[];
  window: number;
}

/** Alguien que ya se leyó. waiting: todavía no contestó la red. counted: ya se paga por esa persona. */
export interface ReadPerson {
  person: number;
  name: string;
  status: "waiting" | "counted" | "invalid";
  txHash: string | null;
}

/** Un juego en /auspiciar, como está en la red. Los montos, en USDC de prueba. */
export interface GameState {
  /** signing: falta poner la plata. open: ya está puesta y llega gente. closed: terminó. */
  phase: "signing" | "open" | "closed";
  account: string;
  station: number | null;
  deposit: number;
  people: ReadPerson[];
  /** Quienes llegan ahora, en orden. */
  arriving: Arrival[];
  /** Lo que ya cobró quien organiza. */
  paid: number;
  /** Cada vez que cobró: leyendo despacio, el contrato paga de a una persona. */
  payments: Array<{ amount: number; txHash: string }>;
  /** Cuando alguien quiso sumar a una persona sin este celular: lo que contestó la red, 102. */
  cheat: { name: string; code: number; txHash: string } | null;
  /** Lo que volvió a esta cuenta. Null hasta que termina. */
  returned: number | null;
  /** La página pública de este auspicio. */
  path: string | null;
  txs: SponsorTxs;
}

/** Lo que hace falta para leer a la gente sin preguntarle nada al servidor: lo mismo que baja un escáner al abrir su puesto. */
export interface GameGate {
  /** La llave pública del evento, en base64url. */
  eventKey: string;
  /** El contrato de las entradas. */
  passes: string[];
}

/** Lo que contesta /api/auspiciar. */
export interface GameAnswer extends SponsorAnswer<GameState> {
  gate: GameGate | null;
}

export type GameAction =
  | { action: "look" | "start" | "cheat" | "finish" }
  | { action: "sign"; signed: Signed[] }
  | { action: "read"; reads: Array<{ code: string; scannedAt: string; proof: { key: string; signature: string } }> };


// ---------- Quien auspicia un evento de verdad ----------

/** Un celular de la puerta que pide contar para el auspicio. */
export interface DoorPhone {
  /** Su llave pública, en base64url. */
  key: string;
  /** Las seis letras que muestra ese celular, para comparar. Quien auspicia no usa las que dice el servidor: las saca de la llave (event.ts). */
  letters: string;
  /** waiting: espera que lo autoricen. active: cuenta. retired: ya no. */
  status: "waiting" | "active" | "retired";
}

/** Cómo va el auspicio de un evento, para quien puso la plata. Los montos, en USDC. */
export interface EventSponsorState {
  /** invited: nadie tomó el enlace. signing: este celular empezó y falta terminar. open: la plata está puesta. closed: lo que sobró volvió. */
  phase: "invited" | "signing" | "open" | "closed";
  /** Si este celular es el que auspicia. False: el enlace lo tomó otro, y acá solo se mira. */
  isMine: boolean;
  account: string | null;
  station: number | null;
  deposit: number;
  /** La página pública de este auspicio. */
  path: string | null;
  /** Lo que dice la red. Null si no se le preguntó o no contestó. */
  numbers: { people: number; maxPeople: number; released: number; pending: number; refund: number; closed: boolean } | null;
  /** Personas leídas que esperan que se autorice el celular que las leyó. */
  waiting: number;
  /** Los celulares de la puerta. Solo para quien auspicia. */
  phones: DoorPhone[];
  txs: SponsorTxs;
}

export type EventSponsorAction =
  | { action: "look" | "close" }
  | { action: "start"; shown: Pick<Deal, "perPerson" | "maxPeople" | "advance"> }
  | { action: "sign"; signed: Signed[] }
  | { action: "phone"; key: string; counts: boolean };
