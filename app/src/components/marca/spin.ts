// Las cuentas del baile (DancingMark.tsx), aparte de la pantalla para poder probarlas: cómo gira la marca mientras se espera, y
// cómo frena hasta quedar plantada en la pose del logo.
import { REST } from "./aro.ts";

/** A cuántos grados por segundo baila: una vuelta y cuarto. Es también lo más rápido que va cuando se planta. */
export const CRUISE = 450;
/** Cuántos grados más y menos se inclina mientras baila, y cada cuántos segundos va y viene. */
const LEAN = 6;
const LEAN_EVERY = 2.3;
/** El resorte con el que se planta: se pasa apenas, vuelve y se queda quieta, como la aguja de una brújula. */
const PULL = 42;
const DRAG = 9.4;

export interface Spin {
  /** Cuánto se inclina la aguja y hacia dónde cae, en grados. */
  tilt: number;
  turn: number;
  /** Grados por segundo. */
  speed: number;
  /** Hace cuántos segundos que va y viene. */
  sway: number;
}

/** Quieta, como el logo. */
export const resting = (): Spin => ({ ...REST, speed: 0, sway: 0 });
/** A poco más de una vuelta de plantarse: para la pantalla que se abre cuando algo ya quedó. */
export const arriving = (): Spin => ({ tilt: REST.tilt + LEAN, turn: REST.turn - 400, speed: CRUISE, sway: 0 });

/** Dónde se va a plantar: en la próxima vuelta que le deje lugar para frenar. */
export const landingFor = (spin: Spin): number => REST.turn + 360 * Math.ceil((spin.turn + 120 - REST.turn) / 360);
export const hasLanded = (spin: Spin, landing: number): boolean => Math.abs(landing - spin.turn) < 0.3 && Math.abs(spin.speed) < 3;

/** Lo que se mueve en un ratito, de 16 milésimas o menos. Sin `landing`, baila; con él, frena hasta quedarse ahí. */
export function advance(spin: Spin, seconds: number, landing: number | null): void {
  const ease = 1 - Math.exp(-5 * seconds);
  spin.sway += seconds;
  // De lejos, el resorte tira de más: sin el tope, en vez de frenar pegaría primero un latigazo.
  if (landing === null) spin.speed += (CRUISE - spin.speed) * ease;
  else spin.speed = Math.min(CRUISE, spin.speed + (PULL * (landing - spin.turn) - DRAG * spin.speed) * seconds);
  spin.turn += spin.speed * seconds;
  const lean = landing === null ? LEAN * Math.sin((spin.sway * 2 * Math.PI) / LEAN_EVERY) : 0;
  spin.tilt += (REST.tilt + lean - spin.tilt) * ease;
}
