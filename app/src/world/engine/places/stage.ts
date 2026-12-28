// El escenario: la pantalla con el nombre y la bandera del evento, el telón y tres reflectores que de noche se notan.
import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from "three";
import { Board, writeCentered } from "../kit/board.ts";
import { paintMark, type Dress } from "../kit/dress.ts";
import type { Materials } from "../kit/materials.ts";
import type { Point } from "../kit/math.ts";
import { ACCENT, ACCENT_DEEP, CREAM, INK, SLATE, STONE, WOOD, WOOD_DARK, YELLOW } from "../kit/palette.ts";
import { box, cylinder, floating, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { beam } from "./beam.ts";
import { PlaceModel, type CrewSpot } from "./model.ts";

const SCREEN = { width: 2.76, height: 1.5, y: 1.93, z: -0.77 };
const SCREEN_COLOR = "#13223A";
const SPOTLIGHTS = [
  { x: -1.3, color: YELLOW },
  { x: 0, color: CREAM },
  { x: 1.3, color: "#FF9265" },
];

const platform = (): BufferGeometry[] => [
  box(4.4, 0.5, 2.3, WOOD, {}, 0.08),
  box(4.46, 0.14, 2.36, WOOD_DARK, { y: 0.4 }, 0.05),
  box(1.2, 0.26, 0.5, WOOD_DARK, { z: 1.36 }, 0.04),
  ...[-2.05, 2.05].map((x) => box(0.22, 2.9, 0.22, INK, { x, y: 0.5, z: -0.7 }, 0.05)),
  box(4.5, 0.26, 0.3, INK, { y: 3.3, z: -0.7 }, 0.06),
  box(3, 1.75, 0.14, INK, { y: 1.05, z: -0.85 }, 0.06),
];

/** El telón, recogido a los costados: cuatro pliegues por lado. */
const curtains = (): BufferGeometry[] =>
  [-1, 1].flatMap((side) =>
    Array.from({ length: 4 }, (_, i) =>
      cylinder(0.11, 0.14, 2.65, i % 2 ? ACCENT : ACCENT_DEEP, { x: side * (1.6 + i * 0.13), y: 0.52, z: -0.58 }, 8),
    ),
  );

const microphone = (): BufferGeometry[] => [
  cylinder(0.12, 0.17, 0.05, INK, { x: 0.75, y: 0.54, z: 0.45 }, 12),
  cylinder(0.02, 0.02, 0.72, INK, { x: 0.75, y: 0.56, z: 0.45 }, 6),
  sphere(0.07, STONE, { x: 0.75, y: 1.3, z: 0.45 }, 8),
];

export class Stage extends PlaceModel {
  override readonly crew: readonly CrewSpot[] = [{ x: 0.45, z: 0.2, heading: 0, above: 0.54 }];
  private readonly screen = new Board(512, (512 * SCREEN.height) / SCREEN.width);
  private readonly spotlights: { object: Group; light: MeshBasicMaterial }[];

  constructor(materials: Materials) {
    super();
    const screen = new Mesh(new PlaneGeometry(SCREEN.width, SCREEN.height), new MeshBasicMaterial({ map: this.screen.texture }));
    screen.position.set(0, SCREEN.y, SCREEN.z);
    this.spotlights = SPOTLIGHTS.map(({ x, color }) => spotlight(x, color, materials));
    this.object.add(
      standing([...platform(), ...curtains(), ...microphone()], materials.toy),
      screen,
      ...this.spotlights.map(({ object }) => object),
    );
  }

  override dress(dress: Dress): void {
    this.screen.draw((context, width, height) => {
      context.fillStyle = SCREEN_COLOR;
      context.fillRect(0, 0, width, height);
      paintMark(context, dress, width / 2, height * 0.35, height * 0.46, CREAM);
      context.fillStyle = CREAM;
      writeCentered(context, dress.name, { x: width / 2, y: height * 0.78, maxWidth: width * 0.88, maxLetter: height * 0.17, minLetter: height * 0.12 });
    });
  }

  override step({ time, night }: Tick): void {
    this.spotlights.forEach(({ object, light }, i) => {
      object.rotation.z = Math.sin(time * 0.8 + i * 2) * 0.3;
      object.rotation.x = -0.3 + Math.sin(time * 0.6 + i) * 0.16;
      light.opacity = night * 0.42;
    });
  }

  /** Atrás no va nadie, y adelante se deja lugar para ver. */
  override blocks({ z }: Point): boolean {
    return z < 2.1;
  }
}

function spotlight(x: number, color: string, materials: Materials): { object: Group; light: MeshBasicMaterial } {
  const object = new Group();
  object.position.set(x, 3.24, -0.5);
  const lens = new Mesh(new CylinderGeometry(0.16, 0.16, 0.04, 12), new MeshBasicMaterial({ color }));
  lens.position.y = -0.33;
  const cone = beam(new CylinderGeometry(0.14, 0.75, 2.6, 18, 6, true).translate(0, -1.62, 0), 2.92, color);
  object.add(floating([cylinder(0.12, 0.19, 0.32, SLATE, { y: -0.32 }, 12)], materials.toy), lens, cone);
  return { object, light: cone.material };
}
