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
  | { step: "phone"; network: string; entry: string; term: KeyTerm };

/** Lo que vuelve: la firma, en base64url. La llave no viaja nunca. `key` es el celular, en `phone`. */
export interface Signed {
  step: SignRequest["step"];
  signature: string;
  key?: string;
}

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
  /** Cuando alguien quiso sumar a una persona sin este celular: lo que contestó la red, 102. */
  cheat: { name: string; code: number; txHash: string } | null;
  /** Lo que volvió a esta cuenta. Null hasta que termina. */
  returned: number | null;
  /** La página pública de este auspicio. */
  path: string | null;
  /** Las transacciones, para abrirlas en un explorador. */
  txs: { account?: string; money?: string; station?: string; phone?: string; deposit?: string; paid?: string; back?: string };
}

/** Lo que hace falta para leer a la gente sin preguntarle nada al servidor: lo mismo que baja un escáner al abrir su puesto. */
export interface GameGate {
  /** La llave pública del evento, en base64url. */
  eventKey: string;
  /** El contrato de las entradas. */
  passes: string[];
}

/** Por qué no se pudo:
 *    closed      no hay evento de práctica, o ya terminó
 *    too_many    esta conexión jugó muchas veces; full_today: se terminaron los de hoy
 *    busy        otra pestaña está en eso
 *    signature   la firma no es de esa cuenta
 *    not_read    esa lectura no tiene la firma de este celular
 *    usdc        no se consiguió el USDC de prueba
 *    network     la red de prueba no contestó */
export type GameError = "closed" | "too_many" | "full_today" | "busy" | "signature" | "not_read" | "usdc" | "network" | "bad_request";

/** Lo que contesta /api/auspiciar. `sign`: lo que falta firmar. `now`: la hora del servidor, en milisegundos. */
export interface GameAnswer {
  state: GameState | null;
  deal: Deal | null;
  gate: GameGate | null;
  sign: SignRequest[];
  now: number;
  error?: GameError;
}

export type GameAction =
  | { action: "look" | "start" | "cheat" | "finish" }
  | { action: "sign"; signed: Signed[] }
  | { action: "read"; reads: Array<{ code: string; scannedAt: string; proof: { key: string; signature: string } }> };

/** Lo que manda el celular con cada pedido: su cuenta, la prueba de que es suya y la llave con la que lee. */
export interface GameCaller {
  account: string;
  proof: string;
  reader: string;
}
