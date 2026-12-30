// La medianoche de fin de año: el mismo reloj en la pared del evento y en el celular de cada persona, para que todo se
// encienda a la vez. Sale solo en un evento que empieza el 31 de diciembre y sigue después de las doce, en la hora de su
// lugar; en los demás no hay nada que mostrar.
//
// Acá están las cuentas: cuándo es, en qué momento va y qué número toca. Cómo se ve lo sabe cada pantalla. No depende
// de ninguna, así que anda igual en el navegador, en el servidor y en las pruebas.
import { timeLimit } from "./time-limit.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Cuánto falta cuando aparece el reloj chico, cuando la cuenta pasa a ser grande y cuando llena la pantalla. */
const SMALL_CLOCK = 10 * MINUTE;
const BIG_COUNT = MINUTE;
const FULL_SCREEN = 10 * SECOND;
/** El instante a oscuras: el final del último segundo. */
const DARK = 500;
/** Lo que duran los fuegos, en segundos. */
export const FIREWORKS_SECONDS = 40;
const FIREWORKS = FIREWORKS_SECONDS * SECOND;
/** Un evento que sigue por días no queda dorado todos esos días: la noche termina, como mucho, al mediodía. */
const LONGEST_NIGHT = 12 * HOUR;
/** Uno sin hora de final se da por abierto este rato: el que empieza el 31 a la noche cruza, y el de la mañana no. */
const WITHOUT_END = 12 * HOUR;
/** Un temporizador del navegador no aguanta más de 24 días: con lo que falta mucho se vuelve a mirar cada hora. */
const LONGEST_WAIT = HOUR;

// ---------- Cuándo es ----------

export interface EventTimes {
  startsAt: string;
  endsAt: string | null;
  /** La zona del evento: "America/La_Paz". */
  timezone: string;
}

export interface NewYear {
  /** El instante en que cambia el año, en milisegundos. */
  at: number;
  /** El año que empieza: el que se prende. */
  year: number;
  /** Hasta cuándo la noche queda dorada. */
  until: number;
  /** No es la de verdad: la pantalla dice que es un ensayo. */
  isRehearsal: boolean;
}

/** Lo que marcan los relojes de ese lugar en un instante, escrito como si fuera la hora de Greenwich. */
function localTime(instant: number, timeZone: string): number {
  const fields = { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" } as const;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", ...fields }).formatToParts(instant);
  const read = (type: keyof typeof fields) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
}

/** Al revés: el instante en que los relojes de ese lugar marcan esa hora. */
function instantOf(local: number, timeZone: string): number {
  // La diferencia con Greenwich se mira ahí cerca: en otra época del año puede ser otra.
  const near = local - (localTime(local, timeZone) - local);
  return near - (localTime(near, timeZone) - local);
}

/** La medianoche del año que cruza un evento, o null si no cruza ninguna. */
export function newYearOf({ startsAt, endsAt, timezone }: EventTimes): NewYear | null {
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start)) return null;
  try {
    const day = new Date(localTime(start, timezone));
    if (day.getUTCMonth() !== 11 || day.getUTCDate() !== 31) return null;
    const year = day.getUTCFullYear() + 1;
    const at = instantOf(Date.UTC(year, 0, 1), timezone);
    const end = Date.parse(endsAt ?? "") || start + WITHOUT_END;
    return end > at ? { at, year, until: Math.min(end, at + LONGEST_NIGHT), isRehearsal: false } : null;
  } catch {
    // Una zona que no existe: ese evento se queda sin festejo, y con todo lo demás.
    return null;
  }
}

// ---------- El ensayo ----------

/** Con qué se pide en la dirección: /vivo/<evento>?ensayo=20, o /p/<pase>?ensayo=20. */
export const REHEARSAL_QUERY = "ensayo";

/** Con cuántos segundos arranca si no se dice, y entre cuáles se acepta. */
const REHEARSAL = { usual: 20, min: 3, max: 15 * 60 };
/** Lo que queda la noche dorada en un ensayo: después la pantalla vuelve sola a lo suyo. */
const REHEARSAL_NIGHT = 20 * SECOND;

/**
 * La medianoche de mentira de "?ensayo=20": dentro de veinte segundos. Con "?ensayo=21:30" es a esa hora del lugar del
 * evento, para ensayar la pared y los celulares juntos. Null si la dirección no pide ninguna.
 */
export function rehearsalOf(text: string | null | undefined, event: EventTimes, now: number): NewYear | null {
  if (text === null || text === undefined) return null;
  const at = Math.round(rehearsalTime(text.trim(), event.timezone, now));
  // En julio, el año nuevo que queda más cerca es el que viene.
  const year = newYearOf(event)?.year ?? new Date(at + 183 * 24 * HOUR).getUTCFullYear();
  return { at, year, until: at + FIREWORKS + REHEARSAL_NIGHT, isRehearsal: true };
}

function rehearsalTime(text: string, timeZone: string, now: number): number {
  const [, hours, minutes] = /^(\d{1,2}):(\d{2})$/.exec(text) ?? [];
  if (hours === undefined) {
    const seconds = Number(text || REHEARSAL.usual);
    return now + Math.min(REHEARSAL.max, Math.max(REHEARSAL.min, Number.isFinite(seconds) ? seconds : REHEARSAL.usual)) * SECOND;
  }
  const today = Math.floor(localTime(now, timeZone) / (24 * HOUR)) * 24 * HOUR;
  const at = instantOf(today + Number(hours) * HOUR + Number(minutes) * MINUTE, timeZone);
  return at > now ? at : at + 24 * HOUR;
}

/** Cuál se muestra ahora. La de verdad manda desde diez minutos antes, aunque alguien haya dejado puesto un ensayo. */
export const currentNewYear = (real: NewYear | null, rehearsal: NewYear | null, now: number): NewYear | null =>
  rehearsal && midnightAt(real, now).phase === "far" ? rehearsal : real;

// ---------- En qué momento va ----------

export type Phase =
  /** Nada que mostrar: falta mucho, la noche ya terminó, o este evento no cruza el año. */
  | "far"
  /** Faltan diez minutos o menos: un reloj chico. */
  | "soon"
  /** El último minuto: la cuenta, en grande. */
  | "lastMinute"
  /** Los últimos diez segundos: un número por segundo que llena la pantalla, mientras se apagan las luces. */
  | "lastTen"
  /** Un instante sin nada. */
  | "dark"
  /** Las doce. */
  | "fireworks"
  /** Desde los cuarenta segundos y hasta que termina el evento. */
  | "golden";

export interface Midnight {
  phase: Phase;
  /** Los segundos que faltan: 10, 9, 8. Desde las doce es cero. */
  count: number;
  /** Cuánto pasó desde las doce, en segundos y con decimales; antes, negativo. De acá sale dónde va cada chispa. */
  since: number;
  /** Dentro de cuántos milisegundos cambia el momento o el número: ahí hay que volver a preguntar. */
  next: number;
}

/** `now` es la hora del servidor (ServerClock). Quien llega tarde cae directo en el momento que va: nunca ve una cuenta vieja. */
export function midnightAt(newYear: NewYear | null, now: number): Midnight {
  if (!newYear) return { phase: "far", count: 0, since: -Infinity, next: LONGEST_WAIT };
  const left = newYear.at - now;
  const since = -left / SECOND;
  if (left > 0) {
    const count = Math.ceil(left / SECOND);
    if (left > SMALL_CLOCK) return { phase: "far", count, since, next: Math.min(left - SMALL_CLOCK, LONGEST_WAIT) };
    if (left <= DARK) return { phase: "dark", count, since, next: left };
    const phase = left > BIG_COUNT ? "soon" : left > FULL_SCREEN ? "lastMinute" : "lastTen";
    return { phase, count, since, next: left - (count > 1 ? (count - 1) * SECOND : DARK) };
  }
  if (-left < FIREWORKS) return { phase: "fireworks", count: 0, since, next: FIREWORKS + left };
  if (now < newYear.until) return { phase: "golden", count: 0, since, next: Math.min(newYear.until - now, LONGEST_WAIT) };
  return { phase: "far", count: 0, since, next: LONGEST_WAIT };
}

/** El número como se escribe: "9:05" mientras falta más de un minuto, y después los segundos solos. */
export const countText = (count: number): string =>
  count > MINUTE / SECOND ? `${Math.floor(count / 60)}:${String(count % 60).padStart(2, "0")}` : String(count);

// ---------- La hora del servidor ----------

/** Lo que se desvía un reloj cada milisegundo, como mucho: una medida vieja vale menos que una nueva igual de buena. */
const DRIFT = 50e-6;
const MEASURE_EVERY = MINUTE;
/** Cuánto se espera a que conteste el servidor. */
const TIMEOUT = 4 * SECOND;
/** Más que esto entre los dos relojes del aparato quiere decir que durmió. */
const SLEPT = SECOND;
/** Hasta medir, con lo que dijo la página al llegar alcanza para notar un reloj muy corrido: antes de esto, no se sabe. */
const HINT_ERROR = 3 * SECOND;
/** Lo que puede tardar en llegar la página con mal wifi. Su hora viene atrasada eso: no quiere decir que el aparato adelante. */
const SLOWEST_PAGE = 30 * SECOND;

/** De dónde salen las horas. Las pruebas ponen las suyas. */
export interface Device {
  /** El reloj de pared, que puede saltar: alguien lo cambia, o se sincroniza solo. */
  wall(): number;
  /** El que nunca salta. En algunos celulares se queda quieto mientras duermen. */
  steady(): number;
  /** Le pregunta la hora al servidor. */
  ask(): Promise<number>;
}

const BROWSER: Device = {
  wall: () => Date.now(),
  steady: () => performance.now(),
  ask: async () => {
    const response = await fetch("/api/hora", { cache: "no-store", signal: timeLimit(TIMEOUT) });
    return ((await response.json()) as { now: number }).now;
  },
};

interface Reading {
  /** Lo que hay que sumarle a cada reloj del aparato para tener la hora del servidor. */
  toWall: number;
  toSteady: number;
  /** Cuánto le puede errar, y cuándo se tomó. */
  error: number;
  takenAt: number;
}

/**
 * La hora del servidor, con un error de unos milisegundos. La del QR (clockOffset, en qr-live.ts) deja pasar hasta tres
 * segundos de diferencia, que ahí sobran: con esa, dos pantallas al lado podían contar "tres" y "uno" a la vez.
 *
 * Pregunta varias veces y se queda con la respuesta que menos tardó: lo que contestó el servidor vale para la mitad del
 * viaje, así que nunca le erra por más de medio viaje. Después sigue con el reloj del aparato: ya no necesita la red.
 */
export class ServerClock {
  private best: Reading | null = null;
  private readonly device: Device;

  /** `hint` es una hora del servidor que ya vino en la página, para mientras no se pudo medir. */
  constructor(hint?: number, device: Device = BROWSER) {
    this.device = device;
    if (hint === undefined) return;
    const ahead = device.wall() - hint;
    if (!(ahead < -HINT_ERROR || ahead > SLOWEST_PAGE)) return;
    this.best = this.reading(hint, HINT_ERROR);
  }

  now(): number {
    return this.best ? this.device.steady() + this.best.toSteady : this.device.wall();
  }

  /** Cuánto le puede errar ahora, en milisegundos. Infinity si todavía no se pudo medir. */
  get error(): number {
    return this.best ? this.errorOf(this.best) : Infinity;
  }

  async measure(times = 5): Promise<void> {
    for (let i = 0; i < times; i++) {
      const sent = this.device.steady();
      const said = await this.device.ask().catch(() => NaN);
      // Sin señal queda la última medida buena.
      if (!Number.isFinite(said)) return;
      const half = (this.device.steady() - sent) / 2;
      this.learn(this.reading(said + half, half));
    }
  }

  /** La pantalla se esconde. Mientras se la veía no durmió: si el reloj de pared saltó, es que lo pusieron en hora. */
  rest(): void {
    if (this.best) this.best = { ...this.best, toWall: this.now() - this.device.wall() };
  }

  /** La pantalla volvió de estar escondida. Si el celular durmió, hasta volver a medir vale lo que avanzó el reloj de pared. */
  wake(): void {
    if (!this.best) return;
    const now = this.device.wall() + this.best.toWall;
    // El que nunca salta solo puede quedarse atrás. Si el atrasado es el de pared, no durmió: lo corrigieron.
    if (now - this.now() > SLEPT) this.best = this.reading(now, HINT_ERROR);
  }

  /**
   * Mide al abrir, cada minuto, al volver a la pantalla y al volver la señal. `onMeasured` avisa cada vez que termina, haya podido o no: quien
   * tenía puesto un temporizador con la hora de antes vuelve a mirar. Un ensayo arranca con la primera, para que su cuenta no salte. Devuelve
   * cómo soltarlo.
   */
  start(onMeasured?: () => void): () => void {
    const measure = (times?: number) => void this.measure(times).then(onMeasured);
    const again = () => measure();
    const turn = () => {
      if (document.hidden) return this.rest();
      this.wake();
      again();
    };
    again();
    const timer = setInterval(() => measure(2), MEASURE_EVERY);
    document.addEventListener("visibilitychange", turn);
    window.addEventListener("online", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", turn);
      window.removeEventListener("online", again);
    };
  }

  /** Se queda con la mejor. Y si la nueva desmiente a la de antes, el aparato durmió o le movieron el reloj: vale la nueva. */
  private learn(reading: Reading): void {
    const { best } = this;
    if (!best) return void (this.best = reading);
    const known = this.errorOf(best);
    const isContradicted = Math.abs(reading.toSteady - best.toSteady) > reading.error + known;
    if (reading.error <= known || isContradicted) this.best = reading;
  }

  private reading(now: number, error: number): Reading {
    const [wall, steady] = [this.device.wall(), this.device.steady()];
    return { toWall: now - wall, toSteady: now - steady, error, takenAt: steady };
  }

  private errorOf({ error, takenAt }: Reading): number {
    return error + (this.device.steady() - takenAt) * DRIFT;
  }
}
