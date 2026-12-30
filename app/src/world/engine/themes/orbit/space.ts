// Lo que rodea al asteroide: su panza de roca, el polvo que brilla, las piedras que flotan y, muy atrás, todo lo demás.
import { Group } from "three";
import type { WorldUniforms } from "../../ground/glsl.ts";
import type { Materials } from "../../kit/materials.ts";
import type { Point } from "../../kit/math.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Viewpoint } from "../../view/framing.ts";
import { Ripples } from "../ripples.ts";
import type { Surroundings } from "../theme.ts";
import { Backdrop } from "./backdrop.ts";
import { createBelly } from "./belly.ts";
import { createDust, type Dust } from "./dust.ts";
import { Debris } from "./rocks.ts";
import { Waves } from "./waves.ts";

/** En el vacío una onda llega más lejos que en el agua. */
const WAVE_REACH = 1.5;

export class Space implements Surroundings {
  readonly object = new Group();
  private readonly backdrop: Backdrop;
  private readonly debris: Debris;
  private readonly ripples = new Ripples();
  private readonly waves = new Waves(this.ripples);
  private readonly dust: Dust;

  constructor(uniforms: WorldUniforms, materials: Materials) {
    this.backdrop = new Backdrop(materials.accent);
    this.debris = new Debris(materials);
    this.object.add(this.backdrop.object, createBelly(uniforms), this.debris.mesh, this.waves.mesh);
    this.dust = createDust(uniforms, this.ripples);
    this.object.add(this.dust.points);
  }

  step(tick: Tick, view: Viewpoint): void {
    this.backdrop.step(tick, view);
    this.debris.step(tick);
    this.ripples.step(tick.dt);
    this.waves.step();
  }

  /** Donde en el agua se abre una onda, acá se abre un aro de luz y el polvo se enciende al paso. */
  ripple(at: Point, reach: number): void {
    this.ripples.open(at, reach * WAVE_REACH);
  }

  /** Allá arriba siempre es de noche: no hay nada que cambiar con la hora. */
  light(): void {}

  gild(isGolden: boolean): void {
    this.dust.gild(isGolden);
    this.waves.gild(isGolden);
    this.backdrop.gild(isGolden);
  }

  shade(share: number): void {
    this.backdrop.shade(share);
  }
}
