// El satélite. Pasa cuando se pone un lugar y cada cincuenta entradas: sale de abajo, abre las alas, avisa dos veces y se
// va.
import { Group, Vector3, type BufferGeometry, type Object3D } from "three";
import type { Materials } from "../../kit/materials.ts";
import { polar, smoothstep, type Point } from "../../kit/math.ts";
import { ACCENT, CREAM, ORANGE, SLATE, WHITE, YELLOW } from "../../kit/palette.ts";
import { pick } from "../../kit/random.ts";
import { box, floating, lathe, rod, sphere } from "../../kit/shapes.ts";
import type { Tick } from "../../kit/tick.ts";
import { LANE_RADIUS } from "../../layout.ts";
import { clearingAwayFrom } from "../clearings.ts";
import type { Visitor } from "../theme.ts";

const PASS_SECONDS = 4.4;
const PASS_LENGTH = 8.5;
/** De qué altura sale, y cuánto sube. */
const LOWEST = -4.5;
const CLIMB = 8;
/** En qué partes del paso manda su señal. */
const SIGNALS = [0.4, 0.58];
const AWAY = -1;
const CELL = "#3D6FD0";
const CELL_LIGHT = "#6C9BEB";

const body = (): BufferGeometry[] => [
  box(0.78, 0.9, 0.78, YELLOW, { y: -0.45 }, 0.1),
  box(0.84, 0.16, 0.84, CREAM, { y: 0.32 }, 0.05),
  box(0.84, 0.16, 0.84, CREAM, { y: -0.5 }, 0.05),
  // La cámara
  box(0.4, 0.34, 0.06, SLATE, { y: -0.16, z: 0.39 }, 0.03),
  sphere(0.05, WHITE, { x: 0.2, y: 0.05, z: 0.41 }, 8),
  // La antena
  lathe([[0, 0], [0.26, 0.05], [0.47, 0.18], [0.53, 0.29], [0.48, 0.24], [0.24, 0.1], [0, 0.06]], CREAM, { y: 0.62 }, 22),
  rod(0.03, 0.5, SLATE, { y: 0.78 }, 6),
  sphere(0.09, ORANGE, { y: 1.06 }, 10),
  rod(0.05, 0.26, SLATE, { y: 0.54 }, 8),
];

/** Un ala, contada desde su bisagra: dos paneles de celdas. */
const wing = (): BufferGeometry[] => [
  rod(0.045, 0.3, SLATE, { x: 0.13, rz: Math.PI / 2 }, 8),
  ...[0, 1].flatMap((panel) => {
    const x = 0.72 + panel * 0.98;
    return [
      box(0.94, 0.05, 0.86, ACCENT, { x, y: -0.03 }, 0.02),
      ...[-0.29, 0, 0.29].flatMap((z, row) =>
        [-0.22, 0.22].map((aside, column) => {
          const color = (row + column + panel) % 2 ? CELL : CELL_LIGHT;
          return box(0.38, 0.05, 0.24, color, { x: x + aside, y: -0.005, z }, 0.01);
        }),
      ),
    ];
  }),
];

export class Satellite implements Visitor {
  readonly object = new Group();
  private readonly wings: Object3D[];
  private readonly onSignal: (at: Point) => void;
  /** Qué parte del paso lleva. */
  private progress = AWAY;
  private heading = 0;
  private readonly start = new Vector3();
  private readonly along = new Vector3();

  constructor(materials: Materials, onSignal: (at: Point) => void) {
    this.onSignal = onSignal;
    this.wings = [0, Math.PI].map((turn) => {
      const hinge = new Group();
      hinge.rotation.y = turn;
      const cells = floating(wing(), materials.toy);
      cells.position.x = 0.4;
      hinge.add(cells);
      return hinge;
    });
    this.object.add(floating(body(), materials.toy), ...this.wings);
    this.object.visible = false;
  }

  appear(away: number): void {
    if (this.progress !== AWAY) return;
    const angle = clearingAwayFrom(away);
    if (angle === undefined) return;
    this.progress = 0;
    this.heading = angle + (pick([-1, 1]) * Math.PI) / 2;
    const { x, z } = polar(angle, LANE_RADIUS + 1);
    this.along.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.start.set(x, LOWEST, z).addScaledVector(this.along, -PASS_LENGTH / 2);
  }

  step({ dt }: Tick): void {
    if (this.progress === AWAY) return;
    const before = this.progress;
    this.progress += dt / PASS_SECONDS;
    this.place(this.progress);
    if (SIGNALS.some((moment) => before < moment && this.progress >= moment)) this.onSignal(this.object.position);
    if (this.progress < 1) return;
    this.progress = AWAY;
    this.object.visible = false;
  }

  private place(progress: number): void {
    const arc = Math.sin(progress * Math.PI);
    this.object.visible = true;
    this.object.position.copy(this.start).addScaledVector(this.along, progress * PASS_LENGTH);
    this.object.position.y += arc * CLIMB;
    this.object.rotation.set(0.35, this.heading + progress * 1.6, 0.2);
    // Llega y se va plegado.
    const open = smoothstep(0.1, 0.32, progress) * (1 - smoothstep(0.74, 0.92, progress));
    for (const hinge of this.wings) hinge.scale.x = Math.max(0.02, open);
    this.object.scale.setScalar(1.1 * smoothstep(0, 0.1, arc));
  }
}
