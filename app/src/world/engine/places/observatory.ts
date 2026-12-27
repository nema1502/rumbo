// La votación del espacio es un observatorio. Los votos son las estrellas que salen por la ranura de su cúpula, por donde
// mira el telescopio.
import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, type BufferGeometry } from "three";
import type { Materials } from "../kit/materials.ts";
import { approach, polar, TAU, type Point3 } from "../kit/math.ts";
import { ACCENT, ACCENT_DEEP, CREAM, INK, SLATE, STONE, STONE_LIGHT, WHITE, YELLOW } from "../kit/palette.ts";
import { ball, box, cylinder, floating, merged, painted, ring, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { beam } from "./beam.ts";
import { ballotBox, VoteBulbs, VotePlace } from "./vote.ts";

const BASE = 0.28;
const DRUM = { top: 1.2, bottom: 1.3, height: 1.85 };
/** Donde se apoya la cúpula. */
const DOME_HEIGHT = BASE + DRUM.height + 0.12;
const DOME_RADIUS = 1.3;
/** El ancho de la ranura, en radianes. */
const SLIT = 0.62;
/** Hacia dónde mira, desde el frente del edificio, y cuánto sube el telescopio. */
const AIM = 1.05;
const ELEVATION = 0.95;
const SWEEP = 0.4;
const POKED_TURN = 6;

const drum = (): BufferGeometry[] => [
  ball(0.9, STONE, { x: -1, y: -0.1, z: -0.6, sy: 0.55 }),
  ball(0.75, STONE_LIGHT, { x: 1.1, y: -0.1, z: -0.5, sy: 0.6 }),
  cylinder(1.42, 1.5, BASE, SLATE, {}, 32),
  cylinder(DRUM.top, DRUM.bottom, DRUM.height, CREAM, { y: BASE }, 32),
  cylinder(1.335, 1.35, 0.3, ACCENT, { y: BASE }, 32),
  cylinder(1.38, 1.3, 0.16, INK, { y: DOME_HEIGHT - 0.14 }, 32),
  box(0.56, 0.98, 0.2, INK, { y: BASE, z: 1.2 }, 0.08),
  sphere(0.045, YELLOW, { x: 0.16, y: 0.78, z: 1.32 }, 8),
];

const windows = (): BufferGeometry[] =>
  [-2.3, -1.1, 1.1, 2.3].map((angle) => box(0.34, 0.5, 0.1, WHITE, { y: 1.12, z: 1.23 }, 0.05).rotateY(angle));

/** La cúpula, abierta adelante, con un reborde a cada lado de la ranura. */
const dome = (): BufferGeometry[] => {
  // three cuenta el giro de una esfera desde el costado; la ranura tiene que quedar mirando hacia +z.
  const shell = new SphereGeometry(DOME_RADIUS, 36, 12, Math.PI / 2 + SLIT / 2, TAU - SLIT, 0, Math.PI / 2);
  const lips = [-1, 1].map((side) =>
    ring(DOME_RADIUS + 0.01, 0.055, CREAM, {}, 14, Math.PI / 2).rotateY(-Math.PI / 2 + (side * SLIT) / 2),
  );
  const seams = [1.5, Math.PI, -1.5].map((angle) =>
    ring(DOME_RADIUS, 0.03, ACCENT_DEEP, {}, 14, Math.PI / 2).rotateY(-Math.PI / 2 + angle),
  );
  return [painted(shell, ACCENT), ...lips, ...seams, sphere(0.1, YELLOW, { y: DOME_RADIUS + 0.06 }, 10)];
};

/** El tubo, parado y contado desde su base. */
const telescope = (): BufferGeometry[] => [
  cylinder(0.3, 0.24, 2.2, CREAM, {}, 20),
  cylinder(0.35, 0.35, 0.22, ACCENT, { y: 1.98 }, 20),
  cylinder(0.315, 0.31, 0.12, INK, { y: 1.45 }, 20),
  cylinder(0.08, 0.08, 0.7, SLATE, { x: 0.36, y: 1.3 }, 10),
];
const LENS_HEIGHT = 2.21;

/** Una vuelta de lucecitas arriba y otra abajo. */
const bulbPoints = (): Point3[] =>
  [{ y: DOME_HEIGHT - 0.06, radius: 1.43 }, { y: BASE + 0.3, radius: 1.37 }].flatMap(({ y, radius }) =>
    Array.from({ length: 28 }, (_, i) => ({ ...polar((i / 28) * TAU, radius), y })),
  );

export class Observatory extends VotePlace {
  readonly mouth = 4.4;
  private readonly head = new Group();
  private readonly beam = beam(new CylinderGeometry(1.5, 0.26, 9, 22, 8, true).translate(0, 4.5, 0), 9, "#FFE6AE");
  private readonly glow = new MeshBasicMaterial({ color: "#FFDFA0" });
  private readonly bulbs = new VoteBulbs(bulbPoints());
  private open = false;
  private brightness = 0;
  private turning = 0;
  private turned = 0;

  constructor(materials: Materials) {
    super();
    const inside = new Mesh(new SphereGeometry(DOME_RADIUS - 0.1, 24, 10, 0, TAU, 0, Math.PI / 2), this.glow);
    const barrel = new Group();
    const lens = new Mesh(new CylinderGeometry(0.29, 0.29, 0.02, 20), this.glow);
    lens.position.y = LENS_HEIGHT;
    this.beam.position.y = LENS_HEIGHT;
    barrel.add(floating(telescope(), materials.toy), lens, this.beam);
    barrel.position.set(0, 0.32, 0.2);
    barrel.rotation.x = Math.PI / 2 - ELEVATION;
    this.head.position.y = DOME_HEIGHT;
    this.head.add(floating(dome(), materials.toy), inside, barrel);
    this.object.add(
      standing([...drum(), ...ballotBox()], materials.toy),
      new Mesh(merged(windows()), materials.window),
      this.head,
      this.bulbs.mesh,
    );
  }

  override vote(open: boolean): void {
    this.open = open;
    this.bulbs.turn(open);
  }

  override poke(): void {
    this.turning = POKED_TURN;
  }

  override step({ dt, time }: Tick): void {
    this.turning -= this.turning * approach(1.1, dt);
    this.turned += this.turning * dt;
    // Recorre el cielo de un lado a otro, y si lo tocan da unas vueltas.
    this.head.rotation.y = AIM + Math.sin(time * 0.22) * SWEEP + this.turned;
    this.brightness += ((this.open ? 1 : 0) - this.brightness) * approach(2, dt);
    this.beam.material.opacity = 0.16 + this.brightness * 0.3;
    this.bulbs.step(dt);
  }
}
