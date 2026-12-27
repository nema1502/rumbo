// Los faroles de la votación, que en el espacio son estrellas. Salen de donde se vota, quedan flotando alrededor de la isla,
// todos iguales, y al cerrar cada uno va a la columna de lo que se votó. Cuándo suben y de a cuántos lo decide
// day/lantern-release.ts.
import { BufferAttribute, BufferGeometry, MeshBasicMaterial, Points, PointsMaterial, type Object3D, type Texture } from "three";
import { LANTERN_WIDTH, type ColumnPlan } from "./day/columns.ts";
import { Board } from "./kit/board.ts";
import { Copies } from "./kit/copies.ts";
import { GLOW } from "./kit/materials.ts";
import { approach, polar, type Point3 } from "./kit/math.ts";
import { between, fraction } from "./kit/random.ts";
import type { Tick } from "./kit/tick.ts";
import type { VoteLight } from "./themes/theme.ts";

const LIMIT = 260;
const ROW_HEIGHT = 0.74;
/** A qué altura empiezan las columnas, y cuánto se corren hacia el fondo para no tapar la plaza. */
const COLUMNS_HEIGHT = 5.4;
const COLUMNS_BACK = 1.5;

interface Lantern extends Point3 {
  /** Su sitio en el cielo. */
  home: Point3 & { angle: number };
  /** Su sitio en una columna, si el resultado está a la vista. */
  column: Point3 | null;
  /** Cuánto falta para que salga, o para que vaya a su columna. */
  delay: number;
  /** De 0 a 1: cuánto se infló y cuánto tomó envión. */
  size: number;
  pull: number;
  offset: number;
}

/** Reparte el cielo sin dejar huecos ni filas: la misma cuenta para el farol 3 y para el 200. */
function homeOf(index: number, { near, far }: VoteLight["sky"]): Lantern["home"] {
  const angle = index * 2.39996 + 0.6;
  const radius = near + (far - near) * Math.sqrt(fraction(index * 0.618 + 0.13));
  return { ...polar(angle, radius), y: 5.5 + 5.5 * fraction(index * 0.377 + 0.4), angle };
}

export class Lanterns {
  readonly objects: Object3D[];
  private lanterns: Lantern[] = [];
  private readonly paper = new MeshBasicMaterial({ vertexColors: true });
  private readonly copies: Copies;
  private readonly halo: Points<BufferGeometry, PointsMaterial>;
  private readonly haloAt = new BufferAttribute(new Float32Array(LIMIT * 3), 3);
  private readonly sky: VoteLight["sky"];
  private readonly hasFront: boolean;
  /** Hacia dónde miran las columnas: a quien mira la pantalla en ese momento. */
  private facing = 0;
  private plan: ColumnPlan | null = null;

  constructor({ shape, glow, sky, hasFront }: VoteLight) {
    this.sky = sky;
    this.hasFront = hasFront;
    this.copies = new Copies(shape, this.paper, LIMIT);
    this.copies.mesh.renderOrder = 2;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", this.haloAt);
    this.halo = new Points(geometry, new PointsMaterial({ map: haloTexture(glow.color), size: glow.size, ...GLOW }));
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 3;
    this.objects = [this.copies.mesh, this.halo];
  }

  get count(): number {
    return this.lanterns.length;
  }

  /** Suben `count` más desde `from`. Con `atOnce` ya están arriba: la votación empezó antes de abrir la pantalla. */
  raise(count: number, from: Point3, atOnce: boolean): void {
    for (let i = 0; i < count && this.lanterns.length < LIMIT; i++) {
      const index = this.lanterns.length;
      const home = homeOf(index, this.sky);
      this.lanterns.push({
        ...(atOnce ? { x: home.x, y: home.y, z: home.z } : from),
        home,
        column: null,
        delay: atOnce ? 0 : 0.15 + i * 0.42,
        size: atOnce ? 1 : 0,
        pull: 0,
        offset: index * 1.7,
      });
    }
  }

  clear(): void {
    this.lanterns = [];
    this.plan = null;
  }

  /** Cada farol va a una columna, en un orden que no dice nada de cuándo subió. Sin plan, vuelven al cielo. */
  arrange(plan: ColumnPlan | null, facing: number): void {
    this.plan = plan;
    this.facing = facing;
    for (const lantern of this.lanterns) lantern.column = null;
    if (!plan) return;
    const order = this.lanterns.map((lantern, i) => ({ lantern, key: fraction(i * 0.7548) })).sort((a, b) => a.key - b.key);
    plan.lanterns.forEach((count, column) => {
      for (let slot = 0; slot < count; slot++) {
        const lantern = order.pop()?.lantern;
        if (!lantern) return;
        lantern.column = this.slotAt(plan, column, slot);
        lantern.pull = 0;
        lantern.delay = between(0, 0.9);
      }
    });
  }

  /** El pie de una columna: ahí va su cartel. */
  columnFoot(column: number): Point3 {
    return this.onScreenPlane(this.plan ? this.columnCenter(this.plan, column) : 0, -0.15);
  }

  /** `viewTurn` es desde qué lado se mira. */
  step({ dt, time, still }: Tick, viewTurn: number): void {
    this.lanterns.forEach((lantern, i) => {
      lantern.delay = Math.max(0, lantern.delay - dt);
      const notYet = lantern.delay > 0 && lantern.size === 0;
      if (notYet) {
        this.hide(i);
        return;
      }
      this.drift(lantern, dt, viewTurn, still);
      this.place(lantern, i, time, viewTurn);
    });
    this.copies.mesh.count = this.lanterns.length;
    this.copies.mesh.visible = this.lanterns.length > 0;
    this.copies.commit();
    this.halo.visible = this.lanterns.length > 0;
    this.halo.geometry.setDrawRange(0, this.lanterns.length);
    this.haloAt.needsUpdate = true;
  }

  /** De día casi no brillan. */
  light(night: number): void {
    this.paper.color.setScalar(0.94 + 0.25 * night);
    this.halo.material.opacity = 0.1 + 0.3 * night;
  }

  private hide(index: number): void {
    this.copies.hide(index);
    // El brillo es un punto y no se puede achicar solo: se lo manda donde no se ve.
    this.haloAt.setXYZ(index, 0, -100, 0);
  }

  private drift(lantern: Lantern, dt: number, viewTurn: number, still: boolean): void {
    lantern.size = Math.min(1, lantern.size + dt * 1.6);
    lantern.pull = Math.min(1, lantern.pull + dt * 0.55);
    const toColumn = lantern.column !== null && lantern.delay <= 0;
    const goal = lantern.column && toColumn ? lantern.column : { ...lantern.home, y: this.heightInSky(lantern.home, viewTurn) };
    const step = still ? 1 : approach((toColumn ? 2.3 : 0.62) * lantern.pull, dt);
    lantern.x += (goal.x - lantern.x) * step;
    lantern.y += (goal.y - lantern.y) * Math.min(1, step * 1.7);
    lantern.z += (goal.z - lantern.z) * step;
  }

  private place({ x, y, z, column, offset, size }: Lantern, index: number, time: number, viewTurn: number): void {
    // En el cielo se mecen; en la columna quedan quietos, para poder contarlos.
    const sway = column ? 0 : 1;
    const at = {
      x: x + Math.sin(time * 0.37 + offset) * 0.35 * sway,
      y: y + Math.sin(time * 0.8 + offset) * 0.2 * sway,
      z: z + Math.cos(time * 0.31 + offset) * 0.35 * sway,
    };
    const front = column ? this.facing : viewTurn + Math.sin(time * 0.5 + offset) * 0.45;
    this.copies.put(index, {
      ...at,
      rx: Math.sin(time * 0.9 + offset) * 0.09 * sway,
      ry: this.hasFront ? front : offset,
      rz: Math.cos(time * 0.7 + offset) * 0.09 * sway,
      size: size * 1.12,
    });
    this.haloAt.setXYZ(index, at.x, at.y + 0.3, at.z);
  }

  /** Atrás de la isla flotan altos; adelante, bajos. */
  private heightInSky(home: Lantern["home"], viewTurn: number): number {
    const behind = 0.5 - 0.5 * Math.cos(home.angle - viewTurn);
    return this.sky.low + (home.y - this.sky.low) * behind ** 0.8;
  }

  private slotAt(plan: ColumnPlan, column: number, slot: number): Point3 {
    const inRow = (slot % plan.perRow) - (plan.perRow - 1) / 2;
    const row = Math.floor(slot / plan.perRow);
    return this.onScreenPlane(this.columnCenter(plan, column) + inRow * LANTERN_WIDTH, 0.55 + row * ROW_HEIGHT);
  }

  private columnCenter(plan: ColumnPlan, column: number): number {
    return (column - (plan.options.length - 1) / 2) * plan.spacing;
  }

  /** Un punto del plano de las columnas, que mira a la cámara: `right` hacia la derecha de la pantalla y `up` hacia arriba. */
  private onScreenPlane(right: number, up: number): Point3 {
    const sin = Math.sin(this.facing);
    const cos = Math.cos(this.facing);
    return { x: cos * right - sin * COLUMNS_BACK, y: COLUMNS_HEIGHT + up, z: -sin * right - cos * COLUMNS_BACK };
  }
}

function haloTexture(color: string): Texture {
  const board = new Board(64, 64).draw((context, width, height) => {
    const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, color);
    glow.addColorStop(0.3, `${color}66`);
    glow.addColorStop(1, `${color}00`);
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  });
  return board.texture;
}
