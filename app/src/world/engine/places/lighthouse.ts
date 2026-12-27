// La votación es un faro. Sus lucecitas dicen una sola cosa: si se está votando. Los votos son los faroles, que suben un
// rato después y de a varios (day/ y lanterns.ts), para que nadie una un farol con quien acaba de votar.
import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, type BufferGeometry } from "three";
import { Copies, type CopyPose } from "../kit/copies.ts";
import type { Materials } from "../kit/materials.ts";
import { approach, TAU } from "../kit/math.ts";
import { ACCENT, CREAM, INK, SLATE, STONE, STONE_LIGHT, WHITE, WOOD, YELLOW } from "../kit/palette.ts";
import { ball, box, cone, cylinder, merged, ring, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { beam } from "./beam.ts";
import { PlaceModel } from "./model.ts";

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

const ballotBox = (): BufferGeometry[] => [
  box(0.9, 0.34, 0.7, WOOD, { z: 1.65 }, 0.04),
  box(0.72, 0.62, 0.55, CREAM, { y: 0.32, z: 1.65 }, 0.05),
  box(0.8, 0.12, 0.63, ACCENT, { y: 0.9, z: 1.65 }, 0.04),
  box(0.36, 0.05, 0.06, INK, { y: 1, z: 1.65 }, 0.01),
];

const windows = (): BufferGeometry[] =>
  [1.35, 2.7].map((y) => box(0.26, 0.4, 0.1, WHITE, { y, z: towerRadius(y) + 0.03 }, 0.05));

/** Una lucecita: dónde está, cuánto falta para que le toque prenderse, cuánto brilla y el destello al prenderse. */
interface Bulb {
  pose: CopyPose;
  delay: number;
  glow: number;
  flash: number;
}

function bulbAt(index: number): Bulb {
  const share = index / BULBS;
  const y = 0.62 + share * 2.92;
  const angle = share * TAU * BULB_TURNS;
  const radius = towerRadius(y - TOWER_BASE) + 0.06;
  return { pose: { x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius }, delay: 0, glow: 0, flash: 0 };
}

export class Lighthouse extends PlaceModel {
  private readonly head = new Group();
  private readonly beam = beam(
    new CylinderGeometry(0.2, 1.7, 9, 20, 8, true).rotateZ(Math.PI / 2).translate(4.7, 0, 0),
    9.2,
    "#FFE2A0",
  );
  private readonly lights = new Copies(new SphereGeometry(0.075, 10, 8), new MeshBasicMaterial(), BULBS);
  private readonly bulbs = Array.from({ length: BULBS }, (_, i) => bulbAt(i));
  private voting = false;
  private turning = IDLE_TURN;
  private readonly off = new Color("#8695A5");
  private readonly on = new Color("#FFD564");
  private readonly shade = new Color();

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
      this.lights.mesh,
    );
    this.bulbs.forEach((bulb, i) => this.paint(bulb, i));
    this.lights.commit();
  }

  /** Se abrió o se cerró la votación. Al abrir, las lucecitas se prenden en espiral, de abajo hacia arriba. */
  vote(open: boolean): void {
    if (this.voting === open) return;
    this.voting = open;
    this.bulbs.forEach((bulb, i) => (bulb.delay = open ? i * 0.025 : 0));
  }

  override poke(): void {
    this.turning = POKED_TURN;
  }

  override step({ dt, night, still }: Tick): void {
    this.turning = still ? 0 : this.turning + (IDLE_TURN - this.turning) * dt * 0.8;
    this.head.rotation.y -= this.turning * dt;
    this.beam.material.opacity = night * 0.3;
    const target = this.voting ? 1 : 0;
    let changed = false;
    this.bulbs.forEach((bulb, i) => {
      if (Math.abs(target - bulb.glow) < 0.01 && bulb.flash === 0) return;
      changed = true;
      this.light(bulb, dt, target);
      this.paint(bulb, i);
    });
    if (changed) this.lights.commit();
  }

  private light(bulb: Bulb, dt: number, target: number): void {
    if (bulb.delay > 0) {
      bulb.delay -= dt;
      if (bulb.delay <= 0) bulb.flash = 1;
      return;
    }
    bulb.glow += (target - bulb.glow) * approach(8, dt);
    bulb.flash = Math.max(0, bulb.flash - dt * 1.3);
  }

  private paint({ pose, glow, flash }: Bulb, index: number): void {
    this.lights.put(index, { ...pose, size: 1 + glow * 0.35 + flash * 1.3 });
    this.lights.tint(index, this.shade.copy(this.off).lerp(this.on, glow));
  }
}
