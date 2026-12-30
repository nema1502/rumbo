// Las doce en el celular, en números: cuándo entran, qué se siente en la mano y cómo respira la luz. Va con la misma partitura que la pared
// (world/midnight-show.ts), y por eso las dos pantallas hacen lo mismo en el mismo instante. Acá no se dibuja nada, y se prueba solo.
import { glowAt, THUNDER } from "../../../world/midnight-show.ts";
import type { NewYear } from "../../../lib/medianoche.ts";

/** En segundos desde las doce: cuándo se pinta todo, cuándo se pone negra la pantalla y cuándo ya se leyó el afiche entero. */
export const [PREPARES, OPENS, RESTS] = [-600, -15, 13.2] as const;

/**
 * - far: falta mucho, o la noche ya terminó.
 * - ready: hay que tener todo pintado.
 * - live: está pasando. Quien llega tarde cae donde va.
 * - late: ya pasó. Quien no lo vio encuentra la puerta, que se le abre, y su afiche.
 */
export type Stage = "far" | "ready" | "live" | "late";
const STARTS: readonly (readonly [since: number, stage: Stage])[] = [[PREPARES, "ready"], [OPENS, "live"], [RESTS, "late"]];
/** Un temporizador del navegador no aguanta más de 24 días: con lo que falta mucho se vuelve a mirar cada hora. */
const LONGEST_WAIT = 3600_000;

/** En qué momento va, y dentro de cuántos milisegundos hay que volver a mirar. */
export function stageAt(newYear: NewYear | null, now: number): { stage: Stage; next: number } {
  if (!newYear || now >= newYear.until) return { stage: "far", next: LONGEST_WAIT };
  const since = (now - newYear.at) / 1000;
  const stage = STARTS.filter(([at]) => since >= at).pop()?.[1] ?? "far";
  const following = STARTS.find(([at]) => since < at)?.[0];
  const left = following === undefined ? newYear.until - now : (following - since) * 1000;
  return { stage, next: Math.min(Math.max(1, left), LONGEST_WAIT) };
}

// ---------- La cuenta ----------

/** Cuánta luz da cada número, de 0 a 1, y cuánta queda antes del que sigue: cada uno nace más apagado, y en los últimos tres casi no queda nada. */
const litOf = (count: number): number => 1 - (10 - count) / 24;
const restOf = (count: number): number => (count > 3 ? 0.28 : [0, 0, 0.04, 0.1][count]!) * litOf(count);
/** La que hay mientras se levanta el celular. */
const WAITING = 0.36;

/** Un momento de una animación: qué parte va, y cuánto se ve. */
export interface Frame {
  offset: number;
  opacity: number;
}

/**
 * Lo negro que tapa todo, desde que se abre la pantalla hasta las doce. Es la luz de la escena: cada número pega, se sostiene y se apaga, y el
 * último medio segundo no queda nada. Va en una sola animación, que mueve la placa: así los celulares laten a la vez, y con la pared.
 */
export function veilFrames(): Frame[] {
  const frames: [since: number, light: number][] = [[OPENS, WAITING], [-10, WAITING]];
  for (let count = 10; count > 1; count--) frames.push([0.09 - count, litOf(count)], [0.56 - count, 0.86 * litOf(count)], [0.92 - count, restOf(count)], [1 - count, restOf(count)]);
  frames.push([-0.91, litOf(1)], [-0.64, 0.86 * litOf(1)], [-0.5, 0], [0, 0]);
  return frames.map(([since, light]) => ({ offset: Number((1 - since / OPENS).toFixed(5)), opacity: Number((1 - light).toFixed(3)) }));
}

/** Una brasa: del oro casi blanco del diez al naranja hondo del uno. Son los colores del número de la pared, de arriba hacia abajo. */
export const EMBERS: readonly (readonly [at: string, ten: string, zero: string])[] = [["14%", "#ffe0a0", "#ff8c1f"], ["58%", "#ffc04d", "#ee6a10"], ["92%", "#ffa826", "#c24a0a"]];

// ---------- Lo que siente la mano ----------

export interface Buzz {
  at: number;
  /** En milisegundos: lo que vibra, lo que para, lo que vibra. */
  pattern: number | number[];
}
/** Un golpecito por número. Después de la oscuridad, con el trueno, un golpe que se deshace. */
export const BUZZES: readonly Buzz[] = [...Array.from({ length: 10 }, (_, i): Buzz => ({ at: i - 10 + 0.42, pattern: 60 })), { at: THUNDER, pattern: [350, 30, 90, 50, 60, 80, 40] }];

// ---------- La luz que respira ----------

/** Desde que la luz se junta en el hueco hasta que se terminan los fuegos, sube y baja con el cielo de la pared: la sala entera respira. */
export const BREATH = { from: 2.4, until: 40, step: 0.25 } as const;
/** Se la suaviza a un segundo: en la mano, y a oscuras, un golpe de luz por fuego sería mucho. */
const AROUND = [-0.5, -0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5];
export function breathAt(since: number): number {
  const glow = AROUND.reduce((sum, by) => sum + glowAt(since + by), 0) / AROUND.length;
  return 0.25 + 0.75 * glow;
}
/** Lo mismo, como lo pide el navegador: lo mueve la placa y no hay que hacer nada en cada cuadro. Empieza y termina con toda la luz. */
export function breathFrames(): Frame[] {
  const { from, until, step } = BREATH;
  const count = Math.round((until - from) / step);
  return Array.from({ length: count + 1 }, (_, i) => ({ offset: i / count, opacity: i === 0 || i === count ? 1 : Number(breathAt(from + i * step).toFixed(3)) }));
}
