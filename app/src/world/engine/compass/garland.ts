// La guirnalda de la plaza: ocho postes, el cable y sus focos, que de noche se prenden.
import { Color, Group, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Object3D } from "three";
import { Copies } from "../kit/copies.ts";
import type { Materials } from "../kit/materials.ts";
import { polar, TAU, type Point3 } from "../kit/math.ts";
import { ACCENT, SLATE } from "../kit/palette.ts";
import { cylinder, rod, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { GROUND_HEIGHT } from "../layout.ts";

const POSTS = 8;
const BULBS_PER_SPAN = 5;
const RADIUS = 5;
const POST_HEIGHT = 2.3;
/** Cuánto cuelga el cable en el medio de cada tramo. */
const SAG = 0.5;
const COLORS = ["#FFD98A", "#FFC46B", "#FFE9BC"];

const postAngle = (index: number): number => ((index + 0.5) / POSTS) * TAU;

/** Un punto del cable: entre dos postes va derecho, no en arco, y cuelga. `along` va de 0 a 1. */
function cablePoint(span: number, along: number): Vector3 {
  const half = Math.PI / POSTS;
  const angle = postAngle(span) + along * half * 2;
  const straight = Math.cos(half) / Math.cos((along - 0.5) * half * 2);
  const { x, z } = polar(angle, RADIUS * straight);
  return new Vector3(x, POST_HEIGHT - Math.sin(along * Math.PI) * SAG, z);
}

function cableBetween(from: Vector3, to: Vector3): BufferGeometry {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const lying = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.divideScalar(length));
  const middle = from.clone().lerp(to, 0.5);
  return rod(0.014, length, SLATE, {}, 4).applyQuaternion(lying).translate(middle.x, middle.y, middle.z);
}

function posts(): BufferGeometry[] {
  return Array.from({ length: POSTS }, (_, i) => {
    const { x, z } = polar(postAngle(i), RADIUS);
    const cables = Array.from({ length: BULBS_PER_SPAN }, (_, k) =>
      cableBetween(cablePoint(i, k / BULBS_PER_SPAN), cablePoint(i, (k + 1) / BULBS_PER_SPAN)),
    );
    return [cylinder(0.045, 0.06, POST_HEIGHT, SLATE, { x, z }, 7), sphere(0.09, ACCENT, { x, z, y: 2.34 }, 8), ...cables];
  }).flat();
}

export class Garland {
  readonly object = new Group();
  private readonly posts: Object3D;
  private readonly bulbs: Copies;
  private readonly bulbAt: Vector3[];
  private readonly colors = COLORS.map((color) => new Color(color));
  private readonly tinted = new Color();
  private isDimmed = false;

  constructor(materials: Materials) {
    this.posts = standing(posts(), materials.toy);
    this.posts.position.y = GROUND_HEIGHT;
    this.bulbAt = Array.from({ length: POSTS * BULBS_PER_SPAN }, (_, i) =>
      cablePoint(Math.floor(i / BULBS_PER_SPAN), ((i % BULBS_PER_SPAN) + 0.5) / BULBS_PER_SPAN),
    );
    this.bulbs = new Copies(new SphereGeometry(0.09, 8, 6), new MeshBasicMaterial(), this.bulbAt.length);
    this.dim(null);
    this.object.add(this.posts, this.bulbs.mesh);
  }

  /** Dónde cuelga cada foco, sin contar el vaivén. */
  get hanging(): readonly Point3[] {
    return this.bulbAt.map(({ x, y, z }) => ({ x, y: GROUND_HEIGHT + y - 0.1, z }));
  }

  /** Apaga focos: `lit` dice cuánto queda de cada uno, de 0 a 1. Con null están todos prendidos, como cualquier otra noche. */
  dim(lit: ((index: number) => number) | null): void {
    if (!lit && !this.isDimmed && this.bulbs.mesh.instanceColor) return;
    this.isDimmed = lit !== null;
    this.bulbAt.forEach((_, i) => this.bulbs.tint(i, this.tinted.copy(this.colors[i % this.colors.length]!).multiplyScalar(lit?.(i) ?? 1)));
  }

  step({ time, night }: Tick): void {
    this.bulbAt.forEach(({ x, y, z }, i) => {
      const swing = Math.sin(time * 1.6 + i * 0.4) * 0.03;
      const glow = 0.9 + night * (0.45 + 0.2 * Math.sin(time * 2.3 + i * 1.9));
      this.bulbs.put(i, { x, y: GROUND_HEIGHT + y - 0.1 + swing, z, size: glow });
    });
    this.bulbs.commit();
  }
}
