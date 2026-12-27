// Lo que se le manda a quien mira la pantalla en vivo. Cada pestaña abierta pide sus números cada tres segundos, y la pared de un
// evento puede estar abierta en cincuenta: se lee una vez y se contesta a todas. Quien organiza lee siempre de nuevo, porque
// acaba de cambiar algo y lo quiere ver.
import type { DayLog } from "../../world/replay.ts";
import type { EventRecord } from "../repo.ts";
import { LIVE_RANKING_SIZE } from "../stands.ts";
import { getLiveState, type LiveState } from "../vivo.ts";
import { readDay } from "./dia.ts";

/**
 * Quién mira: quien organiza, el proyector con su enlace o cualquiera, si el evento es de muestra. A esa pared llega quien quiera
 * y se inscribe quien quiera, así que no lleva ni un nombre de pila.
 */
export type Viewer = "panel" | "screen" | "sample";
const RANKING_ROWS: Record<Viewer, number> = { panel: LIVE_RANKING_SIZE, screen: LIVE_RANKING_SIZE, sample: 0 };

/** De cuántas respuestas se acuerda, y por cuánto. La del día cuenta horas que ya pasaron: puede esperar más. */
const MAX_ANSWERS = 200;
const LIVE_MS = 2000;
const DAY_MS = 30_000;

/** Contesta lo mismo a todos los que preguntan mientras se lee, y por `freshMs` después. Si falla, falla para todos y se olvida. */
export function shared<T>(freshMs: number): (key: string, read: () => Promise<T>) => Promise<T> {
  const answers = new Map<string, { answer: Promise<T>; until: number }>();
  return (key, read) => {
    const known = answers.get(key);
    if (known && Date.now() < known.until) return known.answer;
    const fresh = { answer: read(), until: Infinity };
    answers.delete(key);
    answers.set(key, fresh);
    const [oldest] = answers.keys();
    if (oldest !== undefined && answers.size > MAX_ANSWERS) answers.delete(oldest);
    fresh.answer.then(
      () => (fresh.until = Date.now() + freshMs),
      () => (fresh.until = 0),
    );
    return fresh.answer;
  };
}

const sharedState = shared<LiveState>(LIVE_MS);
const sharedDay = shared<DayLog>(DAY_MS);

export function liveStateFor(viewer: Viewer, event: EventRecord): Promise<LiveState> {
  const read = () => getLiveState(event, RANKING_ROWS[viewer]);
  return viewer === "panel" ? read() : sharedState(`${viewer}:${event.id}`, read);
}

export function dayFor(viewer: Viewer, event: EventRecord): Promise<DayLog> {
  return viewer === "panel" ? readDay(event) : sharedDay(event.id, () => readDay(event));
}
