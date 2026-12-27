// La cinta de la pantalla en vivo. La isla ya cuenta casi todo con sus números: acá sale lo que pasa una sola vez, y muy de vez
// en cuando lo que un número no explica. El resto del tiempo no está. Quien usa un lector de pantalla se entera de todo.
import { formatAmount, type Lang, type T } from "../../../i18n/index.ts";
import type { TemplateId } from "../../../lib/plantillas.ts";
import { formatDollars } from "../../../world/money.ts";
import { placeText } from "../../../world/place-text.ts";
import type { WorldNews, WorldSponsor } from "../../../world/types.ts";

/** "heard" se dice en voz alta y no se escribe; "small" sale si la cinta estuvo callada un rato; "big", siempre. */
export type Weight = "heard" | "small" | "big";

export interface TapeLine {
  text: string;
  weight: Weight;
  /** Es sobre plata: lleva la moneda adelante. */
  isMoney?: boolean;
}

/** Lo que hace falta para decir una noticia con las palabras del evento. */
export interface TapeContext {
  t: T;
  lang: Lang;
  template: TemplateId | null;
  registered: number;
  sponsor: WorldSponsor | null;
  /** El día repetido va tan rápido que un "¡Ya son 50!" saldría con setenta adentro. */
  isReplay: boolean;
}

/** Cada cuántas personas se festeja. La isla hace lo suyo en el mismo número (engine/day/day.ts). */
const MILESTONE = 50;

/** Una noticia de la isla, en una frase. */
export function lineFor(news: WorldNews, { t, lang, template, registered, sponsor, isReplay }: TapeContext): TapeLine {
  const count = (n: number) => formatAmount(lang, n);
  const say = (key: string, vars?: Record<string, string>) => t(`mundo.vivo.cinta.${key}`, vars);
  switch (news.kind) {
    case "entered":
      if (news.total % MILESTONE === 0 && !isReplay) return { text: say("hito", { n: count(news.total) }), weight: "big" };
      return { text: say("adentro", { n: count(news.total), total: count(registered) }), weight: "heard" };
    case "counted":
      return { text: say("counted", { monto: formatDollars(lang, sponsor?.perPerson ?? 0) }), weight: "small", isMoney: true };
    case "food":
    case "coffee":
    case "shirts":
      return { text: say("handed", { nombre: placeText(t, template, news.kind, "corto"), n: count(news.total) }), weight: "heard" };
    case "stamp":
    case "voted":
      return { text: say(news.kind, { n: count(news.total) }), weight: "heard" };
    case "raffleLocked":
      return { text: say("raffleLocked", { n: count(news.eligible) }), weight: "big" };
    // Quién ganó lo dice la pantalla entera, y cómo terminó, también.
    case "raffleWinner":
      return { text: say("raffleWinner", { n: String(news.pass) }), weight: "heard" };
    case "ended":
      return { text: "", weight: "heard" };
    case "sponsorClosed":
      return { text: say("sponsorClosed", { monto: formatDollars(lang, news.returned) }), weight: "big", isMoney: true };
    case "voteOpened":
    case "voteClosed":
      return { text: say(news.kind), weight: "big" };
  }
}

/** Cuánto queda a la vista cada línea, en milisegundos. */
const STAYS_MS = { small: 4500, big: 6000 };
/** Cuánto calla después de cada una antes de decir algo chico. */
const QUIET_MS = 15_000;
/** Al lector de pantalla no se le lee cada entrada: lo que pasa una vez se dice enseguida, y lo demás, cada tanto. */
const SPEAK_EVERY_MS = 20_000;

export interface Tape {
  /** Lo que se ve, o null si no hay nada que decir. */
  line: TapeLine | null;
  /** Hasta cuándo queda. */
  until: number;
  /** Lo que espera su lugar. */
  next: TapeLine | null;
  spoken: string;
  spokenAt: number;
}

/** Empieza callada. `intro` es lo primero que se dice en voz alta. */
export const startTape = (intro: string): Tape => ({ line: null, until: -Infinity, next: null, spoken: intro, spokenAt: 0 });

function show(tape: Tape, line: TapeLine, now: number): Tape {
  return { ...tape, line, next: null, until: now + STAYS_MS[line.weight === "big" ? "big" : "small"] };
}

function speak(tape: Tape, { text, weight }: TapeLine, now: number): Tape {
  const isDue = text !== "" && (weight === "big" || now - tape.spokenAt >= SPEAK_EVERY_MS);
  return isDue ? { ...tape, spoken: text, spokenAt: now } : tape;
}

/** Llega una línea. Lo que pasa una sola vez no se pierde: si hay otra igual de importante, espera su turno. */
export function hear(before: Tape, line: TapeLine, now: number): Tape {
  const tape = speak(before, line, now);
  if (line.weight === "heard") return tape;
  if (line.weight === "small") return now >= tape.until + QUIET_MS ? show(tape, line, now) : tape;
  return tape.line?.weight === "big" && now < tape.until ? { ...tape, next: line } : show(tape, line, now);
}

/** Pasó el tiempo de la que estaba: sale la que esperaba, o ninguna. */
export function turn(tape: Tape, now: number): Tape {
  if (!tape.line || now < tape.until) return tape;
  return tape.next ? show(tape, tape.next, now) : { ...tape, line: null };
}
