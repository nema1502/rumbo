// Lo que crece alrededor de un lugar cuando ya está puesto: brota de a una planta por vez y se mece.
import type { Object3D } from "three";
import { between } from "../kit/random.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";
import type { Timeline } from "../kit/timeline.ts";
import type { PlantKind } from "../themes/theme.ts";
import type { Planting } from "./plan.ts";

interface Plant {
  object: Object3D;
  size: Spring;
  fullSize: number;
  /** Las piedras no se mecen. */
  sways: boolean;
}

export class Garden {
  readonly objects: Object3D[];
  private readonly plants: Plant[];

  constructor(plantings: readonly Planting[], create: (kind: PlantKind) => Object3D) {
    this.plants = plantings.map(({ kind, x, z, size }) => {
      const object = create(kind);
      object.position.set(x, 0, z);
      object.rotation.y = between(0, 6);
      return { object, size: new Spring(0, 150, 11), fullSize: size, sways: kind !== "rock" };
    });
    this.objects = this.plants.map(({ object }) => object);
  }

  /** `stillThere` se pregunta cuando le toca a cada una: en el medio, el lugar se pudo haber sacado. */
  sprout(timeline: Timeline, stillThere: () => boolean): void {
    this.plants.forEach(({ size }, i) => {
      timeline.after(0.12 + i * 0.13, () => {
        if (stillThere()) size.target = 1;
      });
    });
  }

  wither(): void {
    for (const { size } of this.plants) size.target = 0;
  }

  step({ dt, time }: Tick): void {
    for (const { object, size, fullSize, sways } of this.plants) {
      size.step(dt);
      object.scale.setScalar(Math.max(0.001, size.value * fullSize));
      if (!sways) continue;
      object.rotation.z = Math.sin(time * 1.1 + object.position.x) * 0.035;
      object.rotation.x = Math.cos(time * 0.9 + object.position.z) * 0.03;
    }
  }
}
