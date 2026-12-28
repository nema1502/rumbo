// En qué escena va el juego de /auspiciar y dónde está cada moneda, decidido aparte de cómo se ve. Todo sale de lo que contestó la red
// (lib/sponsor/types.ts), así recargar en cualquier momento vuelve al mismo lugar.
import type { Doing } from "../../../lib/sponsor/desk.ts";
import type { GameState, ReadPerson } from "../../../lib/sponsor/types.ts";

/**
 * Las escenas, en orden:
 *   put       las monedas en su mano, y el botón para ponerlas
 *   putting   la red las está guardando en el frasco
 *   arrive    llega gente, y se la lee
 *   trap      quien organiza quiere sumar a alguien que no vino
 *   trying    lo está intentando
 *   refused   la red dijo que no
 *   back      terminó, y lo que sobra vuelve
 *   end       cómo quedó
 */
export type Step = "put" | "putting" | "arrive" | "trap" | "trying" | "refused" | "back" | "end";

/** Lo que se tocó y todavía no contestó la red. */
export type Gesture = "deposit" | "cheat" | "finish" | null;

/** Con tres personas ya se entendió, y todavía quedan monedas para que vuelvan. */
export const PEOPLE_TO_READ = 3;

/** A quien la red no quiso contar no se le paga: no está entre la gente. */
export const comeIn = (people: readonly ReadPerson[]): ReadPerson[] => people.filter(({ status }) => status !== "invalid");

export function stepOf(state: Pick<GameState, "phase" | "people" | "arriving" | "cheat"> | null, gesture: Gesture): Step {
  if (!state || state.phase === "signing") return gesture === "deposit" ? "putting" : "put";
  if (state.phase === "closed") return "end";
  if (gesture === "finish") return "back";
  if (state.cheat) return "refused";
  if (gesture === "cheat") return "trying";
  return comeIn(state.people).length >= PEOPLE_TO_READ || state.arriving.length === 0 ? "trap" : "arrive";
}

/** Lo que cada escena se queda a la vista cuando ya pasó lo suyo, antes de la que sigue: las monedas tienen que llegar. */
export const STAYS_MS: Record<Step, number> = { put: 0, putting: 1700, arrive: 1500, trap: 0, trying: 0, refused: 0, back: 2600, end: 0 };

/** hand: en su mano. jar: en el frasco. organizer: ya es de quien organiza. */
export type CoinPlace = "hand" | "jar" | "organizer";

export interface PlacedCoin {
  id: number;
  place: CoinPlace;
  /** La red ya lo confirmó. Mientras tanto la moneda ya se movió, y late. */
  isFirm: boolean;
}

/** Dónde está cada moneda. Las primeras son las de más arriba en el frasco, y salen antes. */
export function coinsOf(state: Pick<GameState, "phase" | "people" | "paid" | "returned"> | null, coins: number, perPerson: number): PlacedCoin[] {
  const isIn = state !== null && state.phase !== "signing";
  const spent = isIn ? Math.min(coins, comeIn(state.people).length) : 0;
  const settled = isIn ? Math.round(state.paid / perPerson) : 0;
  return Array.from({ length: coins }, (_, id) => {
    if (id < spent) return { id, place: "organizer", isFirm: id < settled };
    return { id, place: isIn && state.returned === null ? "jar" : "hand", isFirm: true };
  });
}

/** Los tres pasos de verdad que hay detrás de poner la plata, y cuántos ya pasaron. */
export const PUTTING = ["key", "scanner", "money"] as const;
export function puttingDone(doing: Doing, isIn: boolean): number {
  if (isIn) return PUTTING.length;
  return { account: 0, station: 1, deposit: 2 }[doing ?? "account"];
}

/** Qué se le dice a la persona cuando algo no se pudo. */
export type Trouble = "offline" | "slow" | "full" | "over" | "changed";
export function troubleOf(error: string): Trouble {
  if (error === "offline") return "offline";
  if (error === "full_today" || error === "too_many") return "full";
  if (error === "closed") return "over";
  if (error === "wont_sign" || error === "signature") return "changed";
  return "slow";
}
