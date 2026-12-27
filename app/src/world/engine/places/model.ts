// Lo que tiene en común todo lo que se puede poner en la isla. Cada lugar es una clase aparte que dice cómo es, cómo se
// mueve y qué cambia con lo que se eligió. Adentro de un lugar, +z mira al centro de la isla.
import { Group, type Object3D } from "three";
import type { PlaceOptions } from "../../types.ts";
import type { Dress } from "../kit/dress.ts";
import type { Point } from "../kit/math.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";

/** Dónde se para alguien del equipo, y hacia dónde mira, dicho desde el lugar. */
export interface CrewSpot extends Point {
  heading: number;
  /** Si está parado sobre algo, a qué altura del suelo. */
  above?: number;
}

/** Lo que ocupa un lugar, y el pasillo que se deja libre adelante para la fila. */
const FOOTPRINT = 2;
const AISLE = { width: 1.25, length: 3.3 };

export abstract class PlaceModel {
  readonly object = new Group();
  readonly crew: readonly CrewSpot[] = [];

  step(_tick: Tick): void {}

  /** Lo tocaron, o pasó algo ahí: contesta a su manera. */
  poke(): void {}

  /** Lo que se eligió en el evento. Cada lugar mira lo suyo. */
  arrange(_options: PlaceOptions): void {}

  /** El nombre, el color y la bandera del evento. */
  dress(_dress: Dress): void {}

  /** Si ese punto está ocupado. Ahí no se queda parado nadie. */
  blocks({ x, z }: Point): boolean {
    return Math.hypot(x, z) < FOOTPRINT || (Math.abs(x) < AISLE.width && z > 0 && z < AISLE.length);
  }
}

/** Cosas parecidas de las que se ven algunas: aparecen y se van de a una, con un saltito. */
export class Collection {
  private readonly items: readonly { object: Object3D; size: Spring }[];
  private count: number;

  constructor(objects: readonly Object3D[], count: number) {
    this.count = count;
    this.items = objects.map((object, i) => ({ object, size: new Spring(i < count ? 1 : 0, 170, 12.5) }));
  }

  get shown(): number {
    return this.count;
  }

  show(count: number): void {
    this.count = Math.min(count, this.items.length);
  }

  step(dt: number): void {
    this.items.forEach(({ object, size }, i) => {
      size.target = i < this.count ? 1 : 0;
      size.step(dt);
      object.visible = size.value > 0.02;
      object.scale.setScalar(Math.max(0.001, size.value));
    });
  }
}
