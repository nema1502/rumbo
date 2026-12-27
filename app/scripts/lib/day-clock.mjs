// El reloj del día que corre pnpm day: hace pasar cada cosa a su hora. No sabe de la red ni del evento, así que se prueba solo
// (tests/un-dia.test.mjs).
import { sleep } from "./patience.mjs";

/** Por dónde seguir: la hora de lo último que llegó a pasar. Si se cortó, el rato que estuvo cortado no cuenta. */
export const resumeAt = (steps, isDone) => Math.max(0, ...steps.filter(isDone).map(({ at }) => at));

/**
 * Corre lo que falta. Cada persona hace una cosa por vez, y si algo suyo no se pudo, lo que seguía tampoco se intenta: lo sabe
 * `onProblem`, y el día sigue para el resto. Un momento del evento (sin `guest`) espera a que termine lo que ya empezó; si por
 * eso se hizo tarde, el resto del día se corre lo mismo en vez de pasar todo junto. `onSchedule` recibe cuándo termina el día.
 */
export async function liveDay(steps, { from = 0, lengthMs, isDone, act, onProblem, onSchedule }) {
  let opened = Date.now() - from * lengthMs;
  const timeOf = ({ at }) => opened + at * lengthMs;
  const turns = new Map();
  const running = new Set();
  await onSchedule(opened + lengthMs);

  for (const step of steps) {
    if (isDone(step)) continue;
    await sleep(Math.max(0, timeOf(step) - Date.now()));
    if (step.guest === undefined) {
      await Promise.all(running);
      await act(step);
      opened += Math.max(0, Date.now() - timeOf(step));
      await onSchedule(opened + lengthMs);
      continue;
    }
    const turn = (turns.get(step.guest) ?? Promise.resolve()).then(() => act(step));
    turns.set(step.guest, turn);
    const settled = turn.catch((error) => onProblem(step, error)).finally(() => running.delete(settled));
    running.add(settled);
  }
  await Promise.all(running);
  await sleep(Math.max(0, opened + lengthMs - Date.now()));
}
