// La tierra de un lugar: el pedazo de isla que asoma del agua cuando se lo pone, el sendero que lo une a la plaza y la luz
// que tira al piso de noche. Crecen y se achican con él, y la grilla de la isla se rehace solo si algo cambió.
import { PLACES, placePoint } from "../../places.ts";
import type { PlaceId } from "../../types.ts";
import type { IslandField, Lamp, Patch, Trail } from "../ground/field.ts";
import { approach, polar, radians } from "../kit/math.ts";
import { Spring } from "../kit/spring.ts";
import { SITE_PLANS } from "./plan.ts";

/** La luz de la fuente es más suave que la de los demás, y llega a toda la plaza. */
const PLACE_LAMP = { strength: 0.75, spread: 5.5 };
const PLAZA_LAMP = { strength: 0.42, spread: 16 };
/** Dónde empieza cada sendero: contra el dial de la plaza. */
const TRAIL_START = 4.2;

export class Land {
  /** Trae tierra propia. La fuente va en la plaza, y no trae. */
  readonly isOwn: boolean;
  private readonly field: IslandField;
  private readonly size = new Spring(0, 95, 13.5);
  private readonly patch: Patch;
  private readonly trail: Trail;
  private readonly lamp: Lamp;

  constructor(id: PlaceId, field: IslandField) {
    const { land, trailGap, trailWidth } = SITE_PLANS[id];
    const angle = radians(PLACES[id].angle);
    const { distance } = PLACES[id];
    this.isOwn = land !== null;
    this.field = field;
    // La tierra va un poco más adentro que el lugar: la playa de afuera queda más ancha.
    this.patch = { ...polar(angle, distance * 0.985), radius: land ?? 0, growth: 0 };
    this.trail = { from: polar(angle, TRAIL_START), to: polar(angle, distance - trailGap), width: trailWidth, growth: 0 };
    this.lamp = { ...placePoint(id), ...(land === null ? PLAZA_LAMP : PLACE_LAMP), growth: 0 };
    if (this.isOwn) {
      field.patches.push(this.patch);
      field.trails.push(this.trail);
    }
    field.lamps.push(this.lamp);
  }

  rise(): void {
    this.size.target = this.isOwn ? 1 : 0;
  }

  sink(): void {
    this.size.target = 0;
  }

  /** `lit`: el lugar ya está puesto, y su luz se prende. */
  step(dt: number, lit: boolean): void {
    if (!this.size.resting) {
      this.size.step(dt);
      this.patch.growth = Math.max(0, this.size.value);
      this.field.landMoved();
    }
    const trailMoved = ease(this.trail, this.size.target, 6, dt);
    const lampMoved = ease(this.lamp, lit ? 1 : 0, 5, dt);
    if (trailMoved || lampMoved) this.field.marksMoved();
  }
}

/** Acerca a su meta algo que crece. Devuelve si se movió. */
function ease(item: { growth: number }, target: number, rate: number, dt: number): boolean {
  if (item.growth === target) return false;
  item.growth += (target - item.growth) * approach(rate, dt);
  if (Math.abs(target - item.growth) < 0.01) item.growth = target;
  return true;
}
