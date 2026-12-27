// Dónde puede aparecer quien viene a festejar: en los claros entre la isla y el aro, lejos del puente y de lo que se ve a
// lo lejos.
import { radians, turnBetween } from "../kit/math.ts";
import { pick } from "../kit/random.ts";

const CLEARINGS = [100, 125, 150, 250, 270].map(radians);
/** Cuánto lugar le deja a lo que anda por el aro, en radianes. */
const ROOM = 0.35;

/** Uno cualquiera que no esté cerca de `away`. */
export const clearingAwayFrom = (away: number): number | undefined =>
  pick(CLEARINGS.filter((clearing) => Math.abs(turnBetween(clearing, away)) > ROOM));
