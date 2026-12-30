// La puerta: dos torres, el letrero con el nombre del evento y las dos hojas, que se abren cuando abre la inscripción.
import {
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  type BufferGeometry,
} from "three";
import { Board, writeCentered } from "../kit/board.ts";
import { paintCloth, type Dress } from "../kit/dress.ts";
import { Flag } from "../kit/flag.ts";
import type { Materials } from "../kit/materials.ts";
import { ACCENT, CREAM, INK, MINT, SLATE, WHITE, WOOD, WOOD_DARK, YELLOW } from "../kit/palette.ts";
import { box, cone, cylinder, floating, merged, sphere, standing } from "../kit/shapes.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";
import { PlaceModel } from "./model.ts";

const TOWERS = [-1.5, 1.5];
const SIGN = { width: 2.5, height: 0.72, y: 2.3 };
/** Cuánto gira cada hoja abierta del todo. */
const DOOR_SWING = 1.9;

const tower = (x: number): BufferGeometry[] => [
  cylinder(0.46, 0.52, 0.3, SLATE, { x }),
  cylinder(0.4, 0.43, 2, CREAM, { x, y: 0.28 }),
  cylinder(0.5, 0.5, 0.16, ACCENT, { x, y: 2.22 }),
  cone(0.6, 0.85, ACCENT, { x, y: 2.36 }),
  cylinder(0.03, 0.03, 0.95, INK, { x, y: 3.1 }, 6),
];

const windows = (): BufferGeometry[] =>
  TOWERS.flatMap((x) => [0.41, -0.41].map((z) => box(0.26, 0.42, 0.06, WHITE, { x, y: 1.25, z }, 0.03)));

/** Una hoja, contada desde su bisagra. `side` es 1 la derecha y -1 la izquierda. */
const door = (side: number): BufferGeometry[] => [
  box(1.06, 1.85, 0.12, WOOD, { x: -side * 0.54, y: 0.02 }),
  box(0.9, 0.12, 0.17, WOOD_DARK, { x: -side * 0.54, y: 0.4 }, 0.03),
  box(0.9, 0.12, 0.17, WOOD_DARK, { x: -side * 0.54, y: 1.4 }, 0.03),
  sphere(0.08, YELLOW, { x: -side * 0.92, y: 0.95, z: 0.1 }, 8),
  sphere(0.08, YELLOW, { x: -side * 0.92, y: 0.95, z: -0.1 }, 8),
];

export class Gate extends PlaceModel {
  private readonly sign = new Board(512, (512 * SIGN.height) / SIGN.width);
  private readonly cloth = new Board(256, 160);
  private readonly doors: Group[];
  private readonly flags: Flag[];
  private readonly lamp = new Mesh(new SphereGeometry(0.2, 14, 10), new MeshBasicMaterial({ color: CREAM }));
  private readonly carpet = carpet();
  private readonly swing = new Spring(0, 70, 7);
  /** El destello verde de cada entrada, que se apaga solo. */
  private flash = 0;
  /** Qué tan grande es la lámpara de arriba, y cuánto se prende la alfombra, de 0 a 1. A fin de año la cámara pasa entre las dos. */
  lampSize = 1;
  private readonly calm = new Color(CREAM);
  private readonly welcome = new Color(MINT);

  constructor(materials: Materials) {
    super();
    this.doors = [1, -1].map((side) => {
      const hinge = new Group();
      hinge.position.x = side * 1.1;
      hinge.add(standing(door(side), materials.toy));
      return hinge;
    });
    const clothMaterial = new MeshStandardMaterial({ map: this.cloth.texture, side: DoubleSide, roughness: 0.9 });
    this.flags = TOWERS.map((x) => {
      const flag = new Flag(clothMaterial, { width: 0.92, height: 0.58 });
      flag.mesh.position.set(x, 3.74, 0);
      return flag;
    });
    this.lamp.position.y = 3;
    const lintel = box(2.9, 0.2, 0.5, INK, { y: 2.62 }, 0.08);
    this.object.add(
      standing([...TOWERS.flatMap(tower), lintel], materials.toy),
      new Mesh(merged(windows()), materials.window),
      floating([box(2.56, 0.78, 0.5, ACCENT, { y: 1.91 }, 0.06)], materials.toy),
      ...signFaces(this.sign),
      ...this.doors,
      ...this.flags.map((flag) => flag.mesh),
      this.lamp,
      this.carpet,
    );
  }

  open(wide: boolean): void {
    this.swing.target = wide ? 1 : 0;
  }

  /** Alguien entró: la luz se pone verde y se prende la alfombra. */
  welcomeOne(): void {
    this.flash = 1;
  }

  override poke(): void {
    this.swing.push(5);
  }

  override dress(dress: Dress): void {
    this.sign.draw((context, width, height) => {
      context.fillStyle = dress.accent;
      context.fillRect(0, 0, width, height);
      context.fillStyle = dress.onAccent;
      writeCentered(context, dress.name, { x: width / 2, y: height / 2, maxWidth: width * 0.9, maxLetter: height * 0.55, minLetter: height * 0.3 });
    });
    this.cloth.draw((context, width, height) => paintCloth(context, dress, width, height));
  }

  override step({ dt, time }: Tick): void {
    this.swing.step(dt);
    this.doors.forEach((hinge, i) => (hinge.rotation.y = (i === 0 ? 1 : -1) * this.swing.value * DOOR_SWING));
    this.flash = Math.max(0, this.flash - dt * 2.4);
    this.lamp.material.color.copy(this.calm).lerp(this.welcome, Math.min(1, this.flash * 1.6));
    this.lamp.scale.setScalar(Math.max(0.001, (1 + this.flash * 0.5) * this.lampSize));
    this.carpet.material.opacity = this.flash * 0.75 * this.lampSize;
    for (const flag of this.flags) flag.step(time);
  }
}

/** Las dos caras del letrero: una para quien viene por el puente y otra para quien está adentro. */
function signFaces(board: Board): Mesh[] {
  const material = new MeshBasicMaterial({ map: board.texture });
  return [0.27, -0.27].map((z) => {
    const face = new Mesh(new PlaneGeometry(SIGN.width, SIGN.height), material);
    face.position.set(0, SIGN.y, z);
    face.rotation.y = z < 0 ? Math.PI : 0;
    return face;
  });
}

function carpet(): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const material = new MeshBasicMaterial({ color: MINT, transparent: true, opacity: 0, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(1.9, 1.1).rotateX(-Math.PI / 2), material);
  mesh.position.set(0, 0.03, -0.2);
  return mesh;
}
