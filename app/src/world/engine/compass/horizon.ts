// Lo que se ve a lo lejos, atrás de la isla. Al cambiar la ciudad, lo anterior se hunde y asoma lo nuevo.
import { Group, type Mesh, type Object3D } from "three";
import { polar, radians, type Point } from "../kit/math.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";

/** Atrás y un poco a la izquierda: donde no lo tapan ni el escenario ni el faro. */
const SPOT = polar(radians(197), 16.1);

export class Horizon {
  readonly object = new Group();
  readonly point: Point = SPOT;
  private readonly size = new Spring(0, 95, 10);
  private readonly build: (city: string) => Object3D;
  private readonly onRise: () => void;
  /** La ciudad que se ve y la que se pidió. */
  private shown: string | null = null;
  private wanted: string | null = null;

  constructor(build: (city: string) => Object3D, onRise: () => void) {
    this.build = build;
    this.onRise = onRise;
    this.object.position.set(SPOT.x, 0, SPOT.z);
    this.object.rotation.y = 0.25;
  }

  show(city: string): void {
    this.wanted = city;
  }

  step({ dt }: Tick): void {
    if (this.wanted !== this.shown) {
      this.size.target = 0;
      if (this.size.value <= 0.05) this.swap();
    }
    this.size.step(dt);
    const size = Math.max(0.001, this.size.value);
    this.object.scale.setScalar(size);
    this.object.position.y = -0.2 - (1 - Math.min(1, size)) * 1.4;
  }

  private swap(): void {
    if (this.wanted === null) return;
    this.object.traverse(freeShape);
    this.object.clear();
    this.object.add(this.build(this.wanted));
    this.shown = this.wanted;
    this.size.jump(0);
    this.size.target = 1;
    this.onRise();
  }
}

/** Las formas de lo que ya no se ve se sueltan de la placa. Los materiales son de todos. */
function freeShape(object: Object3D | Mesh): void {
  if ("geometry" in object) object.geometry.dispose();
}
