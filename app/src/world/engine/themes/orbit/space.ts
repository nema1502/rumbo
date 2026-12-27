// Lo que rodea al asteroide: su panza de roca, el polvo que brilla, las piedras que flotan y, muy atrás, todo lo demás.
import { Group } from "three";
import type { WorldUniforms } from "../../ground/glsl.ts";
import type { Materials } from "../../kit/materials.ts";
import type { Point } from "../../kit/math.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Viewpoint } from "../../view/framing.ts";
import type { Surroundings } from "../theme.ts";
import { Backdrop } from "./backdrop.ts";
import { createBelly } from "./belly.ts";
import { Dust } from "./dust.ts";
import { Debris } from "./rocks.ts";

/** En el vacío una onda llega más lejos que en el agua. */
const WAVE_REACH = 1.5;

export class Space implements Surroundings {
  readonly object = new Group();
  private readonly backdrop: Backdrop;
  private readonly debris: Debris;
  private readonly dust: Dust;

  constructor(uniforms: WorldUniforms, materials: Materials) {
    this.backdrop = new Backdrop(materials.accent);
    this.debris = new Debris(materials);
    this.dust = new Dust(uniforms);
    this.object.add(this.backdrop.object, createBelly(uniforms), this.debris.mesh, this.dust.points);
  }

  step(tick: Tick, view: Viewpoint): void {
    this.backdrop.step(tick, view);
    this.debris.step(tick);
    this.dust.step(tick.dt);
  }

  /** Donde en el agua se abre una onda, acá el polvo se enciende. */
  ripple(at: Point, reach: number): void {
    this.dust.wave(at, reach * WAVE_REACH);
  }

  /** Allá arriba siempre es de noche: no hay nada que cambiar con la hora. */
  light(): void {}
}
