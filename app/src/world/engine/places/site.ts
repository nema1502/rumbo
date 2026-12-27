// Un lugar plantado en la isla. Al ponerlo asoma su tierra, él cae de arriba, pega y rebota, y le crecen las plantas. Al
// sacarlo se hunde, y el agua le gana.
import { CylinderGeometry, Group, Mesh, type Object3D } from "three";
import type { PlaceId } from "../../types.ts";
import { PLACES, placePoint } from "../../places.ts";
import type { IslandField, Lamp, Patch, Trail } from "../ground/field.ts";
import { approach, fromLocal, polar, radians, toLocal, type Point } from "../kit/math.ts";
import { between } from "../kit/random.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";
import type { Timeline } from "../kit/timeline.ts";
import { GROUND_HEIGHT } from "../layout.ts";
import type { PlantKind } from "../themes/theme.ts";
import type { PlaceModel } from "./model.ts";
import { SITE_PLANS, type Planting } from "./plan.ts";

/** Desde dónde cae, y con qué gravedad. Es más que la de verdad: algo de juguete cae rápido. */
const DROP_HEIGHT = 11;
const DROP_SPEED = -3;
const GRAVITY = 46;
/** Con menos fuerza que esto ya no rebota. */
const BOUNCE_LIMIT = 5;
const BOUNCE = 0.24;
/** Lo que tarda en asomar la tierra antes de que caiga encima. */
const LAND_FIRST = 0.24;
/** Al sacarlo pega un saltito y se hunde. */
const SINK_SPEED = 2.6;
const SINK_DEPTH = -4.5;
const SINK_GRAVITY = 26;

type Phase = "absent" | "falling" | "standing" | "sinking";

/** Lo que el lugar avisa mientras se pone o se saca, para que la isla lo acompañe. */
export interface SiteEvents {
  /** Empieza a asomar su tierra. */
  rising(site: Site): void;
  /** Tocó el piso por primera vez. */
  landed(site: Site): void;
  /** Se empieza a hundir. */
  leaving(site: Site): void;
}

/** Lo que un lugar necesita de la isla. */
export interface SiteSetting {
  field: IslandField;
  timeline: Timeline;
  events: SiteEvents;
  /** Una planta de las que crecen en este mundo. */
  plant(kind: PlantKind): Object3D;
}

interface Plant {
  object: Object3D;
  size: Spring;
  fullSize: number;
  sway: number;
}

/** El pedazo de tierra que trae, con el sendero que lo une a la plaza. */
interface Ground {
  size: Spring;
  patch: Patch;
  trail: Trail;
}

/** La luz que tira al piso de noche. La de la fuente es más suave y llega a toda la plaza. */
const PLACE_LAMP = { strength: 0.75, spread: 5.5 };
const PLAZA_LAMP = { strength: 0.42, spread: 16 };

export class Site {
  readonly id: PlaceId;
  readonly model: PlaceModel;
  readonly point: Point;
  readonly facing: number;
  readonly object = new Group();
  /** Una forma simple que lo encierra: es lo que se busca al tocar. No se dibuja. */
  readonly touchShape: Mesh;

  private wanted = false;
  private phase: Phase = "absent";
  private height = 0;
  private speed = 0;
  private bounces = 0;
  /** Lo que cae y se aplasta. La sombra de su grupo y sus plantas quedan en su lugar. */
  private readonly body = new Group();
  private readonly squash = new Spring(0, 300, 13);
  private readonly ground: Ground | null;
  private readonly lamp: Lamp;
  private readonly plants: Plant[];
  private readonly field: IslandField;
  private readonly timeline: Timeline;
  private readonly events: SiteEvents;

  constructor(id: PlaceId, model: PlaceModel, setting: SiteSetting) {
    const plan = SITE_PLANS[id];
    this.id = id;
    this.model = model;
    this.point = placePoint(id);
    this.facing = plan.facing;
    this.field = setting.field;
    this.timeline = setting.timeline;
    this.events = setting.events;
    this.ground = plan.land === null ? null : groundFor(id, plan.land);
    this.lamp = { ...this.point, ...(plan.land === null ? PLAZA_LAMP : PLACE_LAMP), growth: 0 };
    if (this.ground) {
      this.field.patches.push(this.ground.patch);
      this.field.trails.push(this.ground.trail);
    }
    this.field.lamps.push(this.lamp);
    this.plants = plan.plants.map((planting) => planted(planting, setting.plant(planting.kind)));
    this.body.add(model.object);
    this.object.add(this.body, ...this.plants.map((plant) => plant.object));
    this.object.position.set(this.point.x, GROUND_HEIGHT, this.point.z);
    this.object.rotation.y = this.facing;
    this.object.visible = false;
    this.touchShape = touchShape(id, this.point);
  }

  /** Está puesto, o en camino. */
  get placed(): boolean {
    return this.wanted;
  }

  get standing(): boolean {
    return this.phase === "standing";
  }

  /** La altura de lo más alto que tiene, para su cartel. Sube y baja con él mientras cae. */
  get top(): number {
    return GROUND_HEIGHT + PLACES[this.id].height + this.height;
  }

  /** Un punto dicho desde el lugar, llevado a la isla. */
  toIsland(local: Point): Point {
    return fromLocal(this.point, this.facing, local);
  }

  /** Si ahí no se puede quedar parado nadie. */
  blocks(point: Point): boolean {
    return this.wanted && this.model.blocks(toLocal(this.point, this.facing, point));
  }

  place(delay = 0): void {
    if (this.wanted) return;
    this.wanted = true;
    this.timeline.after(delay, () => {
      if (!this.wanted) return;
      if (this.ground) {
        this.ground.size.target = 1;
        this.events.rising(this);
      }
      this.timeline.after(this.ground ? LAND_FIRST : 0, () => {
        if (this.wanted) this.drop();
      });
    });
  }

  remove(): void {
    if (!this.wanted) return;
    this.wanted = false;
    this.timeline.after(0.3, () => {
      if (this.ground && !this.wanted) this.ground.size.target = 0;
    });
    if (this.phase === "absent") return;
    this.phase = "sinking";
    this.speed = SINK_SPEED;
    for (const plant of this.plants) plant.size.target = 0;
    this.events.leaving(this);
  }

  /** Lo tocaron. */
  poke(): void {
    this.nudge(4.2);
    this.model.poke();
  }

  /** Se aplasta un poco y vuelve: algo pasó ahí. */
  nudge(force: number): void {
    this.squash.push(-force);
  }

  step(tick: Tick): void {
    this.growLand(tick.dt);
    if (this.phase === "falling") this.fall(tick.dt);
    if (this.phase === "sinking") this.sink(tick.dt);
    else this.squash.step(tick.dt);
    if (this.phase === "absent") return;
    const squash = this.squash.value;
    this.body.position.y = this.height;
    // Lo que pierde de alto lo gana de ancho.
    this.body.scale.set(1 - squash * 0.55, Math.max(0.3, 1 + squash), 1 - squash * 0.55);
    this.model.step(tick);
    this.growPlants(tick);
  }

  private drop(): void {
    this.phase = "falling";
    this.height = DROP_HEIGHT;
    this.speed = DROP_SPEED;
    this.bounces = 0;
    // Cae un poco estirado, y se aplasta al pegar.
    this.squash.value = 0.22;
    this.squash.velocity = 0;
    this.object.visible = true;
  }

  private fall(dt: number): void {
    this.speed -= GRAVITY * dt;
    this.height += this.speed * dt;
    if (this.height > 0) return;
    const hit = Math.abs(this.speed);
    this.height = 0;
    this.nudge(Math.min(9.5, hit * 0.42));
    if (this.bounces === 0) this.touchDown();
    this.bounces++;
    if (hit > BOUNCE_LIMIT) this.speed = hit * BOUNCE;
    else this.phase = "standing";
  }

  private touchDown(): void {
    this.events.landed(this);
    this.plants.forEach((plant, i) => {
      this.timeline.after(0.12 + i * 0.13, () => (plant.size.target = this.wanted ? 1 : 0));
    });
  }

  private sink(dt: number): void {
    this.speed -= SINK_GRAVITY * dt;
    this.height += this.speed * dt;
    this.squash.value += (-0.5 - this.squash.value) * approach(5, dt);
    if (this.height > SINK_DEPTH) return;
    this.squash.jump(0);
    this.height = 0;
    this.object.visible = false;
    // Si mientras se hundía se lo volvió a poner, ya está cayendo de nuevo.
    this.phase = "absent";
  }

  /** Con el lugar crecen su tierra, su sendero y su luz. La grilla se rehace solo si algo cambió. */
  private growLand(dt: number): void {
    if (this.ground) {
      const { size, patch, trail } = this.ground;
      if (!size.resting) {
        size.step(dt);
        patch.growth = Math.max(0, size.value);
        this.field.landMoved();
      }
      if (easeGrowth(trail, size.target, 6, dt)) this.field.marksMoved();
    }
    if (easeGrowth(this.lamp, this.phase === "standing" ? 1 : 0, 5, dt)) this.field.marksMoved();
  }

  private growPlants({ dt, time }: Tick): void {
    for (const { object, size, fullSize, sway } of this.plants) {
      size.step(dt);
      object.scale.setScalar(Math.max(0.001, size.value * fullSize));
      object.rotation.z = Math.sin(time * 1.1 + object.position.x) * 0.035 * sway;
      object.rotation.x = Math.cos(time * 0.9 + object.position.z) * 0.03 * sway;
    }
  }
}

/** Acerca a su meta algo que crece. Devuelve si se movió. */
function easeGrowth(item: { growth: number }, target: number, rate: number, dt: number): boolean {
  if (item.growth === target) return false;
  item.growth += (target - item.growth) * approach(rate, dt);
  if (Math.abs(target - item.growth) < 0.01) item.growth = target;
  return true;
}

function groundFor(id: PlaceId, radius: number): Ground {
  const { trailGap, trailWidth } = SITE_PLANS[id];
  const angle = radians(PLACES[id].angle);
  // La tierra va un poco más adentro que el lugar: la playa de afuera queda más ancha.
  const center = polar(angle, PLACES[id].distance * 0.985);
  return {
    size: new Spring(0, 95, 13.5),
    patch: { ...center, radius, growth: 0 },
    trail: { from: polar(angle, 4.2), to: polar(angle, PLACES[id].distance - trailGap), width: trailWidth, growth: 0 },
  };
}

function planted({ kind, x, z, size }: Planting, object: Object3D): Plant {
  object.position.set(x, 0, z);
  object.rotation.y = between(0, 6);
  return { object, size: new Spring(0, 150, 11), fullSize: size, sway: kind === "rock" ? 0 : 1 };
}

function touchShape(id: PlaceId, point: Point): Mesh {
  const { distance, height } = PLACES[id];
  const radius = distance === 0 ? 1.65 : 2.15;
  const shape = new Mesh(new CylinderGeometry(radius, radius, height, 10));
  shape.position.set(point.x, GROUND_HEIGHT + height / 2, point.z);
  shape.updateMatrixWorld();
  return shape;
}
