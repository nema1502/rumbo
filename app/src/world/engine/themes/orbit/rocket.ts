// El cohete de quien auspicia. Da la vuelta por la órbita con la bandera del evento pintada en los costados: de ahí salen
// las monedas cuando llega la fuente, y ahí vuelve lo que sobró al terminar.
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type BufferGeometry,
  type MeshBasicMaterial,
} from "three";
import { Board } from "../../kit/board.ts";
import { paintCloth, type Dress } from "../../kit/dress.ts";
import type { Materials } from "../../kit/materials.ts";
import { polar, radians, TAU, type Point3 } from "../../kit/math.ts";
import { ACCENT, ACCENT_DEEP, CREAM, INK, SLATE, YELLOW } from "../../kit/palette.ts";
import { ball, cylinder, floating, lathe, prism, ring, type Corner } from "../../kit/shapes.ts";
import type { Tick } from "../../kit/tick.ts";
import { LANE_RADIUS } from "../../layout.ts";
import { beam } from "../../places/beam.ts";
import type { Vessel } from "../theme.ts";
import { Trail } from "./trail.ts";

/** Donde está en el dibujo sin motor. */
const FIRST = radians(117);
/** Da una vuelta en poco más de un minuto. */
const SPEED = 0.09;
/** La órbita está inclinada: adelante pasa por abajo del puente, y atrás, por arriba de todo. */
const MIDDLE = 1.3;
const RISE = 3.9;
const SIZE = 1.3;

/** Un punto de la órbita. `aside` es a cuánto del medio, hacia afuera. */
export const orbitPoint = (angle: number, aside = 0): Point3 => ({
  ...polar(angle, LANE_RADIUS + aside),
  y: MIDDLE - RISE * Math.cos(angle),
});

const FIN: readonly Corner[] = [[0.44, -0.28], [0.44, -0.95], [0.98, -1.36], [0.94, -0.92]];
const GLASS = "#7FD3E6";

/** Parado, con la punta para arriba. */
const upright = (): BufferGeometry[] => [
  lathe([[0, -1.04], [0.33, -1.04], [0.5, -0.6], [0.55, -0.05], [0.49, 0.5], [0.3, 1]], CREAM, {}, 28),
  lathe([[0.3, 0.98], [0.33, 1.02], [0.21, 1.3], [0.08, 1.48], [0, 1.51]], ACCENT, {}, 24),
  lathe([[0.37, -1.0], [0.47, -0.76], [0.505, -0.64], [0.48, -0.62]], ACCENT_DEEP, {}, 28),
  cylinder(0.25, 0.34, 0.24, SLATE, { y: -1.26 }, 20),
  ...[0, 1, 2, 3].map((i) => prism(FIN, 0.09, ACCENT, { z: -0.045 }).rotateY(((i + 0.5) / 4) * TAU)),
  // El ojo de buey, uno a cada lado
  ...[1, -1].flatMap((side) => [
    ring(0.17, 0.045, INK, { y: 0.56, z: side * 0.46, rx: side * -0.18 }, 20),
    ball(0.16, GLASS, { y: 0.56, z: side * 0.42, sz: 0.5 }),
  ]),
];

/** La bandera, doblada sobre el costado. Mira hacia +z, un poco para arriba, con la punta del cohete a la derecha. */
const DECAL = { length: 0.86, around: 0.82, radius: 0.562, lean: 0.42 };

function decalShape(): PlaneGeometry {
  const patch = new PlaneGeometry(DECAL.length, DECAL.around, 6, 10);
  const points = patch.getAttribute("position");
  for (let i = 0; i < points.count; i++) {
    const angle = points.getY(i) / DECAL.radius;
    points.setY(i, Math.sin(angle) * DECAL.radius);
    points.setZ(i, Math.cos(angle) * DECAL.radius);
  }
  patch.computeVertexNormals();
  return patch.rotateX(-DECAL.lean);
}

export class Rocket implements Vessel {
  readonly object = new Group();
  private readonly body = new Group();
  private readonly cloth = new Board(256, 244);
  private readonly flame: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly trail = new Trail(orbitPoint);
  private angle = FIRST;

  constructor(materials: Materials) {
    const lying = upright().map((part) => part.rotateZ(-Math.PI / 2));
    const paint = new MeshStandardMaterial({ map: this.cloth.texture, roughness: 0.8 });
    const decals = [0, Math.PI].map((turn) => {
      const decal = new Mesh(decalShape(), paint);
      decal.position.x = -0.08;
      decal.rotation.y = turn;
      return decal;
    });
    const fire = new CylinderGeometry(0.27, 0.04, 1.7, 16, 8, true).translate(0, -0.85, 0).rotateZ(-Math.PI / 2);
    this.flame = beam(fire, 1.75, YELLOW);
    this.flame.position.x = -1.3;
    this.body.scale.setScalar(SIZE);
    this.body.add(floating(lying, materials.toy), ...decals, this.flame);
    this.object.add(this.trail.mesh, this.body);
  }

  get hold(): Point3 {
    const { x, y, z } = this.body.position;
    return { x, y: y + 0.5, z };
  }

  dress(dress: Dress): void {
    this.cloth.draw((context, width, height) => paintCloth(context, dress, width, height));
  }

  step({ time }: Tick): void {
    this.angle = FIRST + time * SPEED;
    const { x, y, z } = orbitPoint(this.angle);
    this.body.position.set(x, y, z);
    // La punta sube y baja con la órbita, y se recuesta hacia la isla como quien dobla.
    const climb = Math.atan((RISE * Math.sin(this.angle)) / LANE_RADIUS);
    this.body.rotation.set(0, this.angle, climb, "YZX");
    this.body.rotateX(-0.16 + Math.sin(time * 1.1) * 0.05);
    const flicker = 1 + 0.12 * Math.sin(time * 23) + 0.08 * Math.sin(time * 37);
    this.flame.scale.set(flicker, 1, 1);
    this.flame.material.opacity = 0.95;
    this.trail.follow(this.angle);
  }
}
