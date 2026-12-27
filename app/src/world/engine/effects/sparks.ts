// Lo que salta: gotas cuando algo cae al agua, polvo cuando pega en el piso, papelitos cuando se festeja. Son siempre los
// mismos cubitos, que se vuelven a usar: si se acaban, el más viejo pasa a ser el nuevo.
import { Color, MeshStandardMaterial, type InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import { TAU, type Point } from "../kit/math.ts";
import { WHITE } from "../kit/palette.ts";
import { between } from "../kit/random.ts";
import { merged, plainBox } from "../kit/shapes.ts";

const LIMIT = 340;

export interface Burst {
  colors: readonly string[];
  count: number;
  /** Con cuánta fuerza salen. */
  force: number;
  /** Cuánto se abren hacia los costados, y cuánto suben. */
  spread?: number;
  rise?: number;
  gravity?: number;
  /** Cuánto duran, comparado con lo de siempre. */
  lasting?: number;
  size?: number;
  /** Papelitos: caen despacio y hamacándose. */
  paper?: boolean;
}

interface Spark {
  /** De 1, recién salida, a 0. */
  life: number;
  fade: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  gravity: number;
  turn: number;
  spin: number;
  paper: boolean;
}

export class Sparks {
  readonly mesh: InstancedMesh;
  private readonly copies: Copies;
  private readonly sparks: (Spark | null)[] = Array.from({ length: LIMIT }, () => null);
  private next = 0;
  private readonly color = new Color();

  constructor() {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    this.copies = new Copies(merged([plainBox(0.17, 0.17, 0.17, WHITE, { y: -0.085 })]), material, LIMIT);
    this.mesh = this.copies.mesh;
  }

  burst(at: Point & { y: number }, { colors, count, force, spread = 0.6, rise = 1, ...rest }: Burst): void {
    for (let i = 0; i < count; i++) {
      const angle = between(0, TAU);
      const out = force * between(0.4, 1) * spread;
      this.sparks[this.next] = {
        life: 1,
        fade: 1 / (between(0.6, 1.1) * (rest.lasting ?? 1)),
        x: at.x + between(-0.2, 0.2),
        y: at.y,
        z: at.z + between(-0.2, 0.2),
        vx: Math.sin(angle) * out,
        vy: force * between(0.7, 1.25) * rise,
        vz: Math.cos(angle) * out,
        size: between(0.5, 1.15) * (rest.size ?? 1),
        gravity: rest.gravity ?? 13,
        turn: between(0, 6),
        spin: between(-9, 9),
        paper: rest.paper ?? false,
      };
      this.copies.tint(this.next, this.color.set(colors[i % colors.length]!));
      this.next = (this.next + 1) % LIMIT;
    }
  }

  step(dt: number, time: number): void {
    this.sparks.forEach((spark, i) => {
      if (!spark) return;
      spark.life -= dt * spark.fade;
      if (spark.life <= 0) {
        this.sparks[i] = null;
        this.copies.hide(i);
        return;
      }
      fly(spark, dt, time);
      const { x, y, z, turn, life, size, paper } = spark;
      const shrink = Math.min(1, life * 3);
      this.copies.put(i, { x, y, z, rx: turn, ry: turn * 0.7, size: size * shrink, flatten: paper ? 0.15 : 1 });
    });
    this.copies.commit();
  }
}

/** Lo más rápido que cae un papelito. */
const PAPER_FALL = -1.5;

function fly(spark: Spark, dt: number, time: number): void {
  spark.vy -= spark.gravity * dt;
  if (spark.paper) {
    spark.vy = Math.max(spark.vy, PAPER_FALL);
    spark.vx *= 1 - dt * 0.9;
    spark.vz *= 1 - dt * 0.9;
    spark.x += Math.sin(time * 5 + spark.turn) * dt * 0.7;
  }
  spark.x += spark.vx * dt;
  spark.y += spark.vy * dt;
  spark.z += spark.vz * dt;
  spark.turn += spark.spin * dt;
}
