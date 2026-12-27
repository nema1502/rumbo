// La cinta de la pantalla en vivo: lo último que pasó, dicho en una frase. Acá se decide qué se dice y cuánto queda a la
// vista. Con cien personas entrando no se puede leer todo: gana lo que pesa más y, a igual peso, lo más nuevo.
import { formatAmount, type Lang, type T } from "../../../i18n/index.ts";
import type { Served } from "../../../world/tables.ts";
import type { WorldNews, WorldSponsor } from "../../../world/types.ts";
import { formatDollars } from "./format.ts";
import { tableName } from "./rows.ts";

export type Weight = "small" | "medium" | "big";

export interface TapeLine {
  text: string;
  weight: Weight;
  /** Es sobre plata: lleva la moneda adelante. */
  coin?: boolean;
}

/** Lo que hace falta para decir una noticia con las palabras del evento. */
export interface TapeContext {
  t: T;
  lang: Lang;
  served: readonly Served[];
  sponsor: WorldSponsor | null;
}

/** Una noticia de la isla, en una frase. */
export function lineFor(news: WorldNews, { t, lang, served, sponsor }: TapeContext): TapeLine {
  const count = (n: number) => formatAmount(lang, n);
  const say = (key: string, vars?: Record<string, string>) => t(`mundo.vivo.cinta.${key}`, vars);
  /** Un dólar no se dice "1 dólares". */
  const sayMoney = (key: string, amount: number, vars?: Record<string, string>) => say(amount === 1 ? `${key}1` : key, { monto: formatDollars(lang, amount), ...vars });
  switch (news.kind) {
    case "entered":
      return { text: say("entered", { n: count(news.total) }), weight: "small" };
    case "counted":
      return { text: sayMoney("counted", sponsor?.perPerson ?? 0, { n: count(news.total) }), weight: "small", coin: true };
    case "food":
    case "coffee":
    case "shirts":
      return { text: say("handed", { nombre: tableName(t, served, news.kind), n: count(news.total) }), weight: "small" };
    case "stamp":
      return { text: say("stamp", { n: count(news.total) }), weight: "small" };
    case "voted":
      return { text: say("voted", { n: count(news.total) }), weight: "medium" };
    case "raffleLocked":
      return { text: say("raffleLocked", { n: count(news.eligible) }), weight: "big" };
    case "raffleWinner":
      return { text: say("raffleWinner", { n: String(news.pass) }), weight: "big" };
    case "sponsorClosed":
      return { text: sayMoney("sponsorClosed", news.returned), weight: "big", coin: true };
    case "voteOpened":
    case "voteClosed":
    case "ended":
      return { text: say(news.kind), weight: "big" };
  }
}

/** Cuánto queda a la vista cada línea antes de dejarle el lugar a otra, en milisegundos. */
const STAYS_MS: Record<Weight, number> = { small: 2000, medium: 3200, big: 6000 };
const RANK: Record<Weight, number> = { small: 0, medium: 1, big: 2 };
/** Al lector de pantalla no se le lee cada entrada: lo que pasa una vez se dice enseguida, y lo demás, cada tanto. */
const SPEAK_EVERY_MS = 20_000;

export interface Tape {
  line: TapeLine;
  /** Hasta cuándo no la saca otra. */
  until: number;
  /** La que espera su lugar. */
  next: TapeLine | null;
  spoken: string;
  spokenAt: number;
}

/** Con qué frase empieza. La saca la primera cosa que pase. */
export function startTape(headline: string): Tape {
  return { line: { text: headline, weight: "small" }, until: 0, next: null, spoken: headline, spokenAt: 0 };
}

function show(tape: Tape, line: TapeLine, now: number): Tape {
  const speaks = line.weight === "big" || now - tape.spokenAt >= SPEAK_EVERY_MS;
  return { line, until: now + STAYS_MS[line.weight], next: null, ...(speaks ? { spoken: line.text, spokenAt: now } : { spoken: tape.spoken, spokenAt: tape.spokenAt }) };
}

/** Llega una línea: sale ya, si no hay otra que se esté leyendo o si pesa más; si no, espera. */
export function hear(tape: Tape, line: TapeLine, now: number): Tape {
  if (now >= tape.until || RANK[line.weight] > RANK[tape.line.weight]) return show(tape, line, now);
  const waits = tape.next === null || RANK[line.weight] >= RANK[tape.next.weight];
  return waits ? { ...tape, next: line } : tape;
}

/** Pasó el tiempo de la que estaba: sale la que esperaba. */
export function turn(tape: Tape, now: number): Tape {
  return tape.next && now >= tape.until ? show(tape, tape.next, now) : tape;
}
