// La fuente del auspicio: arriba, el montón de monedas que puso quien auspicia; al lado, la alcancía del evento. Por cada
// persona contada, una moneda pasa de un lado al otro.
import {
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from "three";
import { Copies, type CopyPose } from "../kit/copies.ts";
import type { Materials } from "../kit/materials.ts";
import { TAU, type Point } from "../kit/math.ts";
import { ACCENT, CREAM, SLATE, YELLOW } from "../kit/palette.ts";
import { between } from "../kit/random.ts";
import { cylinder, lathe, merged, ring, rod, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { PlaceModel } from "./model.ts";

const WATER_LEVEL = 0.44;
const JAR: Point = { x: 2.55, z: 1.75 };
const JAR_ROOM = 1.15;
const BASIN_ROOM = 2.2;

/** De dónde sale una moneda y dónde cae, dicho desde la fuente. */
export const COIN_SOURCE = { x: 0, y: 2.4, z: 0 };
export const COIN_TARGET = { x: JAR.x, y: 1.4, z: JAR.z };

const basin = (): BufferGeometry[] => [
  lathe([[0, 0], [1.42, 0], [1.5, 0.12], [1.5, 0.5], [1.42, 0.58], [1.28, 0.55], [1.24, 0.3], [0, 0.3]], CREAM, {}, 36),
  ring(1.45, 0.05, ACCENT, { y: 0.24, rx: Math.PI / 2 }, 36),
  // El pie y el plato de arriba
  lathe(
    [[0, 0.3], [0.34, 0.3], [0.22, 0.5], [0.17, 1.1], [0.3, 1.35], [0.92, 1.62], [0.96, 1.74], [0.86, 1.74], [0.3, 1.52], [0, 1.5]],
    CREAM,
    {},
    32,
  ),
];

const jar = (): BufferGeometry[] => [
  cylinder(0.62, 0.7, 0.32, SLATE, {}, 24),
  cylinder(0.56, 0.56, 0.06, ACCENT, { y: 0.32 }, 24),
  ring(0.5, 0.06, ACCENT, { y: 1.62, rx: Math.PI / 2 }),
];

/** Monedas amontonadas de las que se ve una parte: el montón baja y la alcancía sube. */
class CoinPile {
  readonly copies: Copies;
  private readonly poses: CopyPose[];
  private shown = -1;

  constructor(poses: CopyPose[], coin: BufferGeometry, material: Material) {
    this.poses = poses;
    this.copies = new Copies(coin, material, poses.length);
  }

  /** `level` va de 0, vacía, a 1. */
  fill(level: number): void {
    const count = Math.round(level * this.poses.length);
    if (count === this.shown) return;
    this.shown = count;
    this.poses.forEach((pose, i) => (i < count ? this.copies.put(i, pose) : this.copies.hide(i)));
    this.copies.commit();
  }
}

/** Un cono de monedas en el plato: más ancho abajo que arriba. */
const heapPoses = (count: number): CopyPose[] =>
  Array.from({ length: count }, (_, i) => {
    const up = i / count;
    const out = 0.72 * (1 - up) ** 0.8 * Math.sqrt(Math.random());
    const angle = between(0, TAU);
    const tilt = { rx: between(-0.5, 0.5), rz: between(-0.5, 0.5) };
    return { x: Math.cos(angle) * out, y: 1.62 + up * 0.85, z: Math.sin(angle) * out, ...tilt };
  });

/** Capas parejas adentro del frasco. */
const jarPoses = (count: number): CopyPose[] =>
  Array.from({ length: count }, (_, i) => {
    const out = i % 7 === 0 ? 0.05 : between(0.1, 0.29);
    const tilt = { rx: between(-0.35, 0.35), rz: between(-0.35, 0.35) };
    return { x: Math.cos(i * 2.4) * out, y: 0.42 + (i / count) * 1.05, z: Math.sin(i * 2.4) * out, size: 0.9, ...tilt };
  });

export class Fountain extends PlaceModel {
  private readonly heap: CoinPile;
  private readonly savings: CoinPile;
  private readonly jar = new Group();
  private readonly jets = new Jets();
  /** El chorro sube más por un momento cuando sale una moneda. */
  private surge = 0;
  /** El frasco se aplasta y vuelve cuando cae una. */
  private bump = 0;
  private left = 1;
  private paid = 0;

  constructor(materials: Materials) {
    super();
    const coin = merged([rod(0.17, 0.055, YELLOW, {}, 14)]);
    const gold = new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 });
    this.heap = new CoinPile(heapPoses(90), coin, gold);
    this.heap.copies.mesh.castShadow = true;
    this.savings = new CoinPile(jarPoses(70), coin, gold);
    this.jar.position.set(JAR.x, 0, JAR.z);
    this.jar.add(standing(jar(), materials.toy), jarGlass(), this.savings.copies.mesh);
    this.object.add(standing(basin(), materials.toy), water(), this.heap.copies.mesh, this.jets.copies.mesh, this.jar);
  }

  /** Qué parte de lo que puso queda en la fuente y qué parte ya pagó. */
  level(left: number, paid: number): void {
    this.left = left;
    this.paid = paid;
  }

  /** Sale una moneda. */
  toss(): void {
    this.surge = 1;
  }

  /** Cayó en la alcancía. */
  catch(): void {
    this.bump = 1;
  }

  override poke(): void {
    this.surge = 1.6;
  }

  override step({ dt, time }: Tick): void {
    this.heap.fill(this.left);
    this.savings.fill(this.paid);
    this.surge = Math.max(0, this.surge - dt * 1.6);
    this.bump = Math.max(0, this.bump - dt * 3.2);
    const squash = Math.sin(this.bump * Math.PI) * 0.12;
    this.jar.scale.set(1 + squash, 1 - squash, 1 + squash);
    this.jets.step(time, 1 + this.surge * 0.5);
  }

  override blocks({ x, z }: Point): boolean {
    return Math.hypot(x, z) < BASIN_ROOM || Math.hypot(x - JAR.x, z - JAR.z) < JAR_ROOM;
  }
}

const STREAMS = 8;
const DROPS_PER_STREAM = 9;

/** Los chorros: gotas que salen del plato y caen en arco. */
class Jets {
  readonly copies: Copies;

  constructor() {
    const drop = new MeshStandardMaterial({ color: "#BFEDEA", roughness: 0.2 });
    this.copies = new Copies(new SphereGeometry(0.055, 7, 5), drop, STREAMS * DROPS_PER_STREAM);
  }

  step(time: number, strength: number): void {
    for (let i = 0; i < STREAMS * DROPS_PER_STREAM; i++) {
      const stream = i % STREAMS;
      const life = (time * 0.85 + Math.floor(i / STREAMS) / DROPS_PER_STREAM + stream * 0.013) % 1;
      const angle = (stream / STREAMS) * TAU + 0.2;
      const out = 0.9 + life * 0.38;
      const height = 1.7 + (life * 1.15 - life * life * 2.4) * strength;
      const falling = height > WATER_LEVEL;
      this.copies.put(i, {
        x: Math.cos(angle) * out,
        y: falling ? height : WATER_LEVEL,
        z: Math.sin(angle) * out,
        size: falling ? 0.75 + life * 0.6 : 0.4,
      });
    }
    this.copies.commit();
  }
}

function water(): Mesh {
  const material = new MeshStandardMaterial({ color: "#5CC4C6", roughness: 0.25 });
  const surface = new Mesh(new CylinderGeometry(1.26, 1.26, 0.04, 32), material);
  surface.position.y = WATER_LEVEL;
  surface.receiveShadow = true;
  return surface;
}

function jarGlass(): Mesh {
  const clear = { transparent: true, opacity: 0.3, depthWrite: false, side: DoubleSide };
  const material = new MeshStandardMaterial({ color: "#DDF3F1", roughness: 0.05, ...clear });
  const glass = new Mesh(new CylinderGeometry(0.5, 0.46, 1.25, 24, 1, true), material);
  glass.position.y = 1;
  return glass;
}
