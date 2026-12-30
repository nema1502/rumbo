// Un lugar plantado en la isla. Al ponerlo asoma su tierra, él cae de arriba, pega y rebota, y le crecen las plantas. Al
// sacarlo se hunde, y el agua le gana.
import { CylinderGeometry, Group, Mesh, type Object3D } from "three";
import { PLACES, placePoint } from "../../places.ts";
import type { PlaceId } from "../../types.ts";
import type { IslandField } from "../ground/field.ts";
import { approach, fromLocal, toLocal, type Point } from "../kit/math.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";
import type { Timeline } from "../kit/timeline.ts";
import { GROUND_HEIGHT } from "../layout.ts";
import type { PlantKind } from "../themes/theme.ts";
import { Garden } from "./garden.ts";
import { Land } from "./land.ts";
import type { PlaceModel } from "./model.ts";
import { SITE_PLANS } from "./plan.ts";

/** Desde dónde cae, y con qué gravedad. Es más que la de verdad: algo de juguete cae rápido. */
const DROP_HEIGHT = 11;
const DROP_SPEED = -3;
const GRAVITY = 46;
/** Con menos fuerza que esto ya no rebota. */
const BOUNCE_LIMIT = 5;
const BOUNCE = 0.24;
/** Lo que tarda en asomar la tierra antes de que caiga encima, y lo que tarda en irse cuando se hunde. */
const LAND_FIRST = 0.24;
const LAND_LAST = 0.3;
/** Al sacarlo pega un saltito y se hunde. */
const SINK_SPEED = 2.6;
const SINK_GRAVITY = 26;
const SINK_DEPTH = -4.5;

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
  private isHidden = false;
  private height = 0;
  private speed = 0;
  private bounces = 0;
  /** Lo que cae y se aplasta. Las plantas quedan en su lugar. */
  private readonly body = new Group();
  private readonly squash = new Spring(0, 300, 13);
  private readonly land: Land;
  private readonly garden: Garden;
  private readonly timeline: Timeline;
  private readonly events: SiteEvents;

  constructor(id: PlaceId, model: PlaceModel, { field, timeline, events, plant }: SiteSetting) {
    this.id = id;
    this.model = model;
    this.point = placePoint(id);
    this.facing = SITE_PLANS[id].facing;
    this.timeline = timeline;
    this.events = events;
    this.land = new Land(id, field);
    this.garden = new Garden(SITE_PLANS[id].plants, plant);
    this.body.add(model.object);
    this.object.add(this.body, ...this.garden.objects);
    this.object.position.set(this.point.x, GROUND_HEIGHT, this.point.z);
    this.object.rotation.y = this.facing;
    this.object.visible = false;
    this.touchShape = touchShape(id, this.point);
  }

  /** No se ve, y sigue en su lugar: la medianoche de fin de año despeja la plaza. */
  set hidden(isHidden: boolean) {
    this.isHidden = isHidden;
    this.show();
  }

  /** Está puesto, o en camino. */
  get placed(): boolean {
    return this.wanted;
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
      this.land.rise();
      if (this.land.isOwn) this.events.rising(this);
      this.timeline.after(this.land.isOwn ? LAND_FIRST : 0, () => {
        if (this.wanted) this.drop();
      });
    });
  }

  remove(): void {
    if (!this.wanted) return;
    this.wanted = false;
    this.timeline.after(LAND_LAST, () => {
      if (!this.wanted) this.land.sink();
    });
    // Se lo sacó antes de que llegara a caer.
    if (this.phase === "absent") return;
    this.phase = "sinking";
    this.speed = SINK_SPEED;
    this.garden.wither();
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
    this.land.step(tick.dt, this.phase === "standing");
    if (this.phase === "absent") return;
    if (this.phase === "falling") this.fall(tick.dt);
    if (this.phase === "sinking") this.sink(tick.dt);
    else this.squash.step(tick.dt);
    // Lo que pierde de alto lo gana de ancho.
    const squash = this.squash.value;
    this.body.position.y = this.height;
    this.body.scale.set(1 - squash * 0.55, Math.max(0.3, 1 + squash), 1 - squash * 0.55);
    this.model.step(tick);
    this.garden.step(tick);
  }

  private show(): void {
    this.object.visible = this.phase !== "absent" && !this.isHidden;
  }

  private drop(): void {
    this.phase = "falling";
    this.height = DROP_HEIGHT;
    this.speed = DROP_SPEED;
    this.bounces = 0;
    // Cae un poco estirado, y se aplasta al pegar.
    this.squash.value = 0.22;
    this.squash.velocity = 0;
    this.show();
  }

  private fall(dt: number): void {
    this.speed -= GRAVITY * dt;
    this.height += this.speed * dt;
    if (this.height > 0) return;
    const hit = Math.abs(this.speed);
    this.height = 0;
    this.nudge(Math.min(9.5, hit * 0.42));
    if (this.bounces === 0) {
      this.garden.sprout(this.timeline, () => this.wanted);
      this.events.landed(this);
    }
    this.bounces++;
    if (hit > BOUNCE_LIMIT) this.speed = hit * BOUNCE;
    else this.phase = "standing";
  }

  private sink(dt: number): void {
    this.speed -= SINK_GRAVITY * dt;
    this.height += this.speed * dt;
    this.squash.value += (-0.5 - this.squash.value) * approach(5, dt);
    if (this.height > SINK_DEPTH) return;
    this.squash.jump(0);
    this.height = 0;
    this.phase = "absent";
    this.show();
  }
}

function touchShape(id: PlaceId, point: Point): Mesh {
  const { distance, height } = PLACES[id];
  const radius = distance === 0 ? 1.65 : 2.15;
  const shape = new Mesh(new CylinderGeometry(radius, radius, height, 10));
  shape.position.set(point.x, GROUND_HEIGHT + height / 2, point.z);
  shape.updateMatrixWorld();
  return shape;
}
