// Lo que la pantalla en vivo le pregunta a la red, con memoria. Cada pantalla abierta pide sus números cada tres segundos, y
// a la red se le pregunta una vez cada treinta. Si no contesta, vale lo último que dijo.
import { describeForLog } from "../log.ts";

const FRESH_MS = 30_000;
/** Lo que se espera a la red: si se cuelga, la pantalla sigue. Lo que llegue más tarde sirve para el próximo pedido. */
const PATIENCE_MS = 4_000;
/** De cuántos eventos distintos se acuerda. */
const MAX_ANSWERS = 200;

interface Answer<T> {
  askedAt: number;
  asking: Promise<void>;
  /** Null si todavía no contestó nunca. */
  value: T | null;
}

type Ask<T> = (key: string, ask: () => Promise<T | null>) => Promise<T | null>;

async function waitFor(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const enough = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  await Promise.race([work, enough]);
  clearTimeout(timer);
}

/** Una pregunta que se recuerda por clave. `what` es lo que se le pregunta, para el registro. */
export function remembered<T>(what: string): Ask<T> {
  const answers = new Map<string, Answer<T>>();

  const askAgain = (key: string, ask: () => Promise<T | null>, last: T | null): Answer<T> => {
    const answer: Answer<T> = { askedAt: Date.now(), value: last, asking: Promise.resolve() };
    answer.asking = ask().then(
      (value) => {
        answer.value = value ?? last;
      },
      (error: unknown) => console.warn(`[vivo] La red no contestó ${what}: ${describeForLog(error)}`),
    );
    const [oldest] = answers.keys();
    if (oldest !== undefined && answers.size >= MAX_ANSWERS) answers.delete(oldest);
    answers.set(key, answer);
    return answer;
  };

  return async (key, ask) => {
    const known = answers.get(key);
    const isFresh = known !== undefined && Date.now() - known.askedAt < FRESH_MS;
    const answer = isFresh ? known : askAgain(key, ask, known?.value ?? null);
    await waitFor(answer.asking, PATIENCE_MS);
    return answer.value;
  };
}
