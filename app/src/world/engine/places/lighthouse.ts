// La votación de la isla es un faro. Los votos son los faroles que salen de su linterna.
import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, type BufferGeometry } from "three";
import type { Materials } from "../kit/materials.ts";
import { TAU, type Point3 } from "../kit/math.ts";
import { ACCENT, CREAM, INK, SLATE, STONE, STONE_LIGHT, WHITE, YELLOW } from "../kit/palette.ts";
import { ball, box, cone, cylinder, merged, ring, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { beam } from "./beam.ts";
import { ballotBox, VoteBulbs, VotePlace } from "./vote.ts";

const BANDS = 5;
const BAND_HEIGHT = 0.68;
const TOWER_BASE = 0.28;
const LAMP_HEIGHT = 4.18;
const BULBS = 60;
/** Cuántas vueltas dan las lucecitas alrededor de la torre. */
const BULB_TURNS = 4.6;
const IDLE_TURN = 0.55;
const POKED_TURN = 7;

/** La torre se afina hacia arriba. */
const towerRadius = (height: number): number => 0.95 - (height / (BANDS * BAND_HEIGHT)) * 0.36;

const rocks = (): BufferGeometry[] => [
  ball(1, STONE, { x: -0.7, y: -0.1, z: -0.5, sy: 0.55 }),
  ball(0.8, STONE_LIGHT, { x: 0.9, y: -0.1, z: -0.6, sy: 0.6 }),
  ball(0.6, STONE, { x: 1.1, y: -0.05, z: 0.4, sy: 0.6 }),
  cylinder(1.1, 1.22, 0.3, SLATE, {}, 28),
];

const tower = (): BufferGeometry[] => [
  ...Array.from({ length: BANDS }, (_, i) => {
    const y = i * BAND_HEIGHT;
    const color = i % 2 ? ACCENT : CREAM;
    return cylinder(towerRadius(y + BAND_HEIGHT), towerRadius(y), BAND_HEIGHT, color, { y: TOWER_BASE + y }, 28);
  }),
  box(0.5, 0.95, 0.16, INK, { y: 0.28, z: 0.86 }, 0.07),
  sphere(0.04, YELLOW, { x: 0.14, y: 0.75, z: 0.95 }, 8),
];

/** El balcón con su baranda, y el techo de la linterna. */
const lantern = (): BufferGeometry[] => [
  cylinder(0.88, 0.7, 0.16, INK, { y: 3.66 }, 24),
  ring(0.84, 0.03, INK, { y: 4.05, rx: Math.PI / 2 }),
  ...Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * TAU;
    return cylinder(0.02, 0.02, 0.26, INK, { x: Math.cos(angle) * 0.84, y: 3.8, z: Math.sin(angle) * 0.84 }, 5);
  }),
  cylinder(0.5, 0.5, 0.08, INK, { y: 4.56 }),
  cone(0.72, 0.62, ACCENT, { y: 4.62 }, 24),
  sphere(0.11, YELLOW, { y: 5.28 }, 10),
];

const windows = (): BufferGeometry[] =>
  [1.35, 2.7].map((y) => box(0.26, 0.4, 0.1, WHITE, { y, z: towerRadius(y) + 0.03 }, 0.05));

/** Las lucecitas suben en espiral por la torre. */
function bulbPoints(): Point3[] {
  return Array.from({ length: BULBS }, (_, i) => {
    const share = i / BULBS;
    const y = 0.62 + share * 2.92;
    const angle = share * TAU * BULB_TURNS;
    const radius = towerRadius(y - TOWER_BASE) + 0.06;
    return { x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius };
  });
}

export class Lighthouse extends VotePlace {
  readonly mouth = 4.3;
  private readonly head = new Group();
  private readonly beam = beam(
    new CylinderGeometry(0.2, 1.7, 9, 20, 8, true).rotateZ(Math.PI / 2).translate(4.7, 0, 0),
    9.2,
    "#FFE2A0",
  );
  private readonly bulbs = new VoteBulbs(bulbPoints());
  private turning = IDLE_TURN;

  constructor(materials: Materials) {
    super();
    const lamp = new Mesh(new CylinderGeometry(0.46, 0.46, 0.76, 20), new MeshBasicMaterial({ color: YELLOW }));
    lamp.position.y = LAMP_HEIGHT;
    this.head.position.y = LAMP_HEIGHT;
    // El haz baja un poco: alumbra el agua y no el cielo.
    this.beam.rotation.z = -0.13;
    this.head.add(this.beam);
    this.object.add(
      standing([...rocks(), ...tower(), ...lantern(), ...ballotBox()], materials.toy),
      new Mesh(merged(windows()), materials.window),
      lamp,
      this.head,
      this.bulbs.mesh,
    );
  }

  override vote(open: boolean): void {
    this.bulbs.turn(open);
  }

  override poke(): void {
    this.turning = POKED_TURN;
  }

  override step({ dt, night, still }: Tick): void {
    this.turning = still ? 0 : this.turning + (IDLE_TURN - this.turning) * dt * 0.8;
    this.head.rotation.y -= this.turning * dt;
    this.beam.material.opacity = night * 0.3;
    this.bulbs.step(dt);
  }
}
