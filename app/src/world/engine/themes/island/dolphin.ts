// El bufeo, el delfín rosado de los ríos de Bolivia. Salta de alegría cuando se pone un lugar y cada cincuenta entradas.
import { Group, Vector3, type BufferGeometry, type Object3D } from "three";
import type { Materials } from "../../kit/materials.ts";
import { polar, radians, turnBetween, type Point } from "../../kit/math.ts";
import { INK } from "../../kit/palette.ts";
import { pick } from "../../kit/random.ts";
import { ball, floating, sphere } from "../../kit/shapes.ts";
import type { Tick } from "../../kit/tick.ts";
import { LANE_RADIUS } from "../../layout.ts";
import type { Visitor } from "../theme.ts";

const SKIN = "#F2A08A";
const BELLY = "#F9C9B8";
const FIN = "#E58E77";

/** Dónde puede saltar: en los claros del agua, lejos del puente y de lo que se ve a lo lejos. */
const CLEARINGS = [100, 125, 150, 250, 270].map(radians);
/** Cuánto lugar le deja al barco, en radianes. */
const ROOM = 0.35;
const JUMP_SECONDS = 1.25;
const JUMP_LENGTH = 4.2;
const JUMP_HEIGHT = 3;
/** En qué parte del salto rompe el agua, al salir y al caer. */
const BREAKS_WATER = [0.08, 0.92];
const GROUNDED = -1;

const body = (): BufferGeometry[] => [
  ball(0.5, SKIN, { sx: 1.55, sy: 0.86, sz: 0.82 }),
  ball(0.38, SKIN, { x: -0.72, y: 0.08, sx: 1.4, sy: 0.7, sz: 0.62 }),
  ball(0.4, BELLY, { x: 0.12, y: -0.16, sx: 1.5, sy: 0.7, sz: 0.72 }),
  // La cabeza y el pico
  ball(0.34, SKIN, { x: 0.55, y: 0.14 }),
  ball(0.13, SKIN, { x: 1.04, y: -0.04, sx: 2.5, sy: 0.7, sz: 0.8 }),
  ball(0.11, BELLY, { x: 1.02, y: -0.12, sx: 2.4, sy: 0.55, sz: 0.7 }),
  // Las aletas
  ball(0.2, FIN, { x: -0.12, y: 0.4, sx: 1.7, sy: 0.6, sz: 0.3 }),
  ...[-1, 1].map((side) => ball(0.2, FIN, { x: 0.18, y: -0.18, z: side * 0.42, sx: 0.8, sy: 0.35, sz: 1.5, rx: side * 0.5 })),
  ...[-1, 1].map((side) => sphere(0.05, INK, { x: 0.74, y: 0.22, z: side * 0.25 }, 8)),
];

const tail = (): BufferGeometry[] =>
  [-1, 1].map((side) => ball(0.22, FIN, { x: -0.18, z: side * 0.24, sx: 0.9, sy: 0.3, sz: 1.5, ry: side * 0.5 }));

export class Dolphin implements Visitor {
  readonly object = new Group();
  private readonly tail: Object3D;
  private readonly onSplash: (at: Point) => void;
  /** Qué parte del salto lleva. */
  private progress = GROUNDED;
  private heading = 0;
  private readonly start = new Vector3();
  private readonly along = new Vector3();

  constructor(materials: Materials, onSplash: (at: Point) => void) {
    this.onSplash = onSplash;
    this.tail = floating(tail(), materials.toy);
    this.tail.position.set(-1.2, 0.1, 0);
    this.object.add(floating(body(), materials.toy), this.tail);
    this.object.scale.setScalar(1.15);
    this.object.visible = false;
  }

  appear(away: number): void {
    if (this.progress !== GROUNDED) return;
    const angle = pick(CLEARINGS.filter((clearing) => Math.abs(turnBetween(clearing, away)) > ROOM));
    if (angle === undefined) return;
    const side = pick([-1, 1]);
    this.progress = 0;
    this.heading = angle + (side * Math.PI) / 2;
    const { x, z } = polar(angle, LANE_RADIUS);
    this.along.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.start.set(x, 0, z).addScaledVector(this.along, -JUMP_LENGTH / 2);
  }

  step({ dt }: Tick): void {
    if (this.progress === GROUNDED) return;
    const before = this.progress;
    this.progress += dt / JUMP_SECONDS;
    this.place(this.progress);
    if (BREAKS_WATER.some((moment) => before < moment && this.progress >= moment)) this.onSplash(this.object.position);
    if (this.progress < 1) return;
    this.progress = GROUNDED;
    this.object.visible = false;
  }

  private place(progress: number): void {
    const arc = Math.sin(progress * Math.PI);
    this.object.visible = true;
    this.object.position.copy(this.start).addScaledVector(this.along, progress * JUMP_LENGTH);
    this.object.position.y = arc * JUMP_HEIGHT - 0.7;
    // Mira hacia donde va, sube y baja de cabeza, y se ladea un poco en el aire.
    this.object.rotation.set(0, this.heading - Math.PI / 2, 0);
    this.object.rotateZ(Math.cos(progress * Math.PI) * 1.05);
    this.object.rotateX(arc * 0.5);
    this.tail.rotation.z = Math.sin(progress * 24) * 0.45;
  }
}
