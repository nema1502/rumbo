// La brújula: el aro con sus marcas, la aguja en la plaza y su eje hueco. La aguja apunta al lugar elegido, y si no hay
// ninguno queda como en el logo, girada 35 grados.
import { Group, Mesh, MeshBasicMaterial, type BufferGeometry, type Object3D } from "three";
import type { Materials } from "../kit/materials.ts";
import { approach, radians, TAU, turnBetween } from "../kit/math.ts";
import { CREAM, NAVY, ORANGE } from "../kit/palette.ts";
import { box, cylinder, floating, lathe, merged, mirrored, plainBox, prism, ring, type Corner } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { GROUND_HEIGHT } from "../layout.ts";
import type { RimLook } from "../themes/theme.ts";

/** El rumbo del logo. */
const RUMBO = radians(-35);
const MARKS = 72;
/** Cada cuántas marcas va una mediana, y cada cuántas una de los cuatro puntos. */
const MEDIUM_EVERY = 6;
const CARDINAL_EVERY = 18;
/** Una aguja de verdad se pasa del norte y vuelve. */
const NEEDLE = { stiffness: 26, damping: 3.6 };

const MARK_SHAPES = {
  small: { width: 0.07, length: 0.32, inset: 0.16, color: CREAM },
  medium: { width: 0.11, length: 0.62, inset: 0.31, color: CREAM },
  cardinal: { width: 0.24, length: 1.1, inset: 0.55, color: ORANGE },
};

/** `ink` es el de las marcas, si no llevan el de siempre. Los cuatro puntos son siempre naranjas. */
function markAt(index: number, ink?: string): BufferGeometry {
  const size = index % CARDINAL_EVERY === 0 ? "cardinal" : index % MEDIUM_EVERY === 0 ? "medium" : "small";
  const { width, length, inset, color } = MARK_SHAPES[size];
  const paint = size === "cardinal" ? color : (ink ?? color);
  return box(width, 0.05, length, paint, { y: 0.755, z: 20.3 - inset }, 0.02).rotateY((index / MARKS) * TAU);
}

const bezel = (color: string, ink?: string): BufferGeometry[] => [
  lathe([[18.75, -0.5], [18.75, 0.62], [18.9, 0.78], [20.45, 0.78], [20.62, 0.62], [20.62, -0.5], [18.75, -0.5]], color, {}, 128),
  ...Array.from({ length: MARKS }, (_, i) => markAt(i, ink)),
];

/** El aro de la noche dorada de fin de año: de obsidiana, con las marcas y los bordes de oro, como el de la credencial negra. */
const GOLDEN = { color: "#121016", ink: "#F5C451", lights: { edge: "#FFC247", windows: "#FFE2A8" } };

/** Los bordes de arriba del aro y sus dos paredes, la de adentro y la de afuera. */
const EDGES = { radii: [18.86, 20.52], height: 0.7 };
const WALLS = { radii: [18.74, 20.63], height: 0.02 };

/** Una línea en cada borde y una ventanita por marca en cada pared. No les da la luz: la dan. */
function lights({ edge, windows }: NonNullable<RimLook["lights"]>): Mesh {
  const lines = EDGES.radii.map((radius) => ring(radius, 0.045, edge, { y: EDGES.height, rx: Math.PI / 2 }, 128));
  const panes = WALLS.radii.flatMap((radius) =>
    Array.from({ length: MARKS }, (_, i) =>
      plainBox(0.34, 0.11, 0.05, windows, { y: WALLS.height, z: radius }).rotateY(((i + 0.5) / MARKS) * TAU),
    ),
  );
  return new Mesh(merged([...lines, ...panes]), new MeshBasicMaterial({ vertexColors: true }));
}

/** Media aguja, partida por el medio: así cada parte es un triángulo. Apunta hacia +y, y acostada, hacia el fondo. */
const NEEDLE_SIDE: readonly Corner[] = [[0, 0.5], [1.25, 0], [0, 4]];

const needleHalf = (color: string, turn: number): BufferGeometry[] =>
  [NEEDLE_SIDE, mirrored(NEEDLE_SIDE)].map((side) => prism(side, 0.05, color, { rx: -Math.PI / 2, ry: turn }));

const hub = (): BufferGeometry[] => [
  ring(0.62, 0.15, NAVY, { y: 0.1, rx: Math.PI / 2 }, 32),
  cylinder(0.5, 0.5, 0.1, CREAM, {}, 28),
];

export class Compass {
  readonly object = new Group();
  private readonly materials: Materials;
  /** El aro de siempre, y el de la noche dorada, que se arma recién cuando hace falta. */
  private readonly rim = new Group();
  private goldenRim: Group | null = null;
  private readonly needle: Object3D;
  private readonly hub: Object3D;
  private angle = RUMBO;
  private speed = 0;
  private goal = RUMBO;
  private held: number | null = null;
  private hubSize = 1;

  constructor(materials: Materials, rim: RimLook) {
    this.needle = floating([...needleHalf(ORANGE, 0), ...needleHalf(NAVY, Math.PI)], materials.toy);
    this.needle.castShadow = false;
    this.needle.position.y = GROUND_HEIGHT + 0.01;
    this.hub = floating(hub(), materials.toy);
    this.hub.position.y = GROUND_HEIGHT + 0.02;
    this.materials = materials;
    this.rim.add(floating(bezel(rim.color), materials.toy));
    if (rim.lights) this.rim.add(lights(rim.lights));
    this.object.add(this.rim, this.needle, this.hub);
  }

  /** Arma el aro dorado sin mostrarlo: a las doce tiene que estar listo. */
  prepareGolden(): void {
    if (this.goldenRim) return;
    this.goldenRim = new Group();
    this.goldenRim.add(floating(bezel(GOLDEN.color, GOLDEN.ink), this.materials.obsidian), lights(GOLDEN.lights));
    this.goldenRim.visible = false;
    this.object.add(this.goldenRim);
  }

  gild(isGolden: boolean): void {
    if (!this.goldenRim) return;
    this.goldenRim.visible = isGolden;
    this.rim.visible = !isGolden;
  }

  /** Hacia dónde apunta. Sin nada, el rumbo del logo. */
  point(toward: number | null): void {
    // La punta naranja está dibujada hacia atrás.
    this.goal = toward === null ? RUMBO : toward + Math.PI;
  }

  /** La deja en ese ángulo, contado desde el norte: la medianoche de fin de año la hace girar. Con null, vuelve sola. */
  hold(angle: number | null): void {
    this.held = angle;
  }

  /** `centerTaken`: en el medio está la fuente, y el eje no se ve. */
  step({ dt, still }: Tick, centerTaken: boolean): void {
    if (still || this.held !== null) {
      this.angle = this.held ?? this.goal;
      this.speed = 0;
    }
    this.speed += (turnBetween(this.angle, this.held ?? this.goal) * NEEDLE.stiffness - this.speed * NEEDLE.damping) * dt;
    this.angle += this.speed * dt;
    this.needle.rotation.y = this.angle;
    this.hubSize += ((centerTaken ? 0 : 1) - this.hubSize) * approach(9, dt);
    this.hub.visible = this.hubSize > 0.02;
    this.hub.scale.setScalar(Math.max(0.001, this.hubSize));
  }
}
