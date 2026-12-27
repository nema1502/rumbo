// Lo que rodea al asteroide: su panza de roca, el polvo que brilla, las piedras que flotan y, muy atrás, las estrellas, un
// planeta y una luna.
import { Group } from "three";
import type { WorldUniforms } from "../../ground/glsl.ts";
import type { Materials } from "../../kit/materials.ts";
import type { Point } from "../../kit/math.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Viewpoint } from "../../view/framing.ts";
import type { Surroundings } from "../theme.ts";
import { createBelly } from "./belly.ts";
import { Dust } from "./dust.ts";
import { Planets } from "./planets.ts";
import { Debris } from "./rocks.ts";
import { Stars } from "./stars.ts";

export class Space implements Surroundings {
  readonly object = new Group();
  private readonly dust: Dust;
  private readonly debris: Debris;
  private readonly stars = new Stars();
  private readonly planets: Planets;

  constructor(uniforms: WorldUniforms, materials: Materials) {
    this.dust = new Dust(uniforms);
    this.debris = new Debris(materials);
    this.planets = new Planets(materials.accent);
    this.object.add(
      this.stars.points,
      this.planets.object,
      createBelly(uniforms, materials.accent),
      this.debris.mesh,
      this.dust.points,
    );
  }

  step(tick: Tick, view: Viewpoint): void {
    this.dust.step(tick.dt);
    this.debris.step(tick);
    this.stars.step(tick, view);
    this.planets.step(view);
  }

  /** Donde en el agua se abre una onda, acá el polvo se enciende. */
  ripple(at: Point, reach: number): void {
    this.dust.wave(at, reach * 1.5);
  }

  /** Allá arriba siempre es de noche: no hay nada que cambiar con la hora. */
  light(): void {}
}
