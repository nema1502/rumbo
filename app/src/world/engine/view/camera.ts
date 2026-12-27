// La cámara: gira alrededor de la isla y va de una toma a otra sin saltos. Quien mira manda: si la mueve con la mano, le
// hace caso enseguida, y por un rato nadie más la toca.
import { PerspectiveCamera, Vector3 } from "three";
import type { Rect } from "../../types.ts";
import { approach, clamp, radians, turnBetween } from "../kit/math.ts";
import { FLAT_MAP_VIEW, type Shot } from "./shots.ts";

const FIELD_OF_VIEW = 26;
/** Cuánto mundo entra a una unidad de distancia. */
const SPREAD = 2 * Math.tan(radians(FIELD_OF_VIEW / 2));
const TILT = { min: 0.26, max: 1.42 };
const DISTANCE = { min: 16, max: 230 };

/** Qué tan rápido llega a la toma nueva. */
export const PACE = { slow: 1.15, calm: 2.6, brisk: 3.4 };
const HAND_PACE = 11;
/** Cuánto dura la prioridad de la mano, en segundos. */
const HAND_SECONDS = 1.2;

interface View {
  turn: number;
  tilt: number;
  distance: number;
  x: number;
  y: number;
  z: number;
  /** Cuántos píxeles se corre el centro, para que la isla quede en el hueco que dejan los paneles. */
  shiftX: number;
  shiftY: number;
}

export class CameraRig {
  readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 5, 400);
  private readonly view: View = { ...FLAT_MAP_VIEW, distance: 90, x: 0, y: 0, z: 0, shiftX: 0, shiftY: 0 };
  private readonly goal: View = { ...this.view };
  private shot: Shot | null = null;
  private free: Rect | null = null;
  private size = { width: 1, height: 1 };
  private pace = PACE.brisk;
  private now = 0;
  private touchedAt = -Infinity;
  private shaking = 0;
  private started = false;
  private readonly projected = new Vector3();

  /** Desde qué lado se mira ahora. */
  get turn(): number {
    return this.view.turn;
  }

  /** Hace cuánto que nadie la mueve. */
  get secondsAlone(): number {
    return this.now - this.touchedAt;
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
    this.camera.aspect = width / height;
    this.reframe();
  }

  /** El hueco libre de la pantalla, o null si está toda libre. */
  setFree(free: Rect | null): void {
    this.free = free;
    this.reframe();
  }

  show(shot: Shot, pace = PACE.calm): void {
    this.shot = shot;
    this.pace = pace;
    if (shot.turn !== undefined) this.goal.turn = this.view.turn + turnBetween(this.view.turn, shot.turn);
    this.reframe();
  }

  /** La mano: cuánto gira y cuánto sube, en radianes. */
  drag(turn: number, tilt: number): void {
    this.touchedAt = this.now;
    this.goal.turn += turn;
    this.goal.tilt = clamp(this.goal.tilt + tilt, TILT.min, TILT.max);
  }

  /** Menos de 1 acerca. */
  zoom(factor: number): void {
    this.touchedAt = this.now;
    this.goal.distance = clamp(this.goal.distance * factor, DISTANCE.min, DISTANCE.max);
  }

  /** Da la vuelta de a poco, sola. */
  drift(turn: number): void {
    this.goal.turn += turn;
  }

  /** Un golpe: algo pesado cayó. */
  shake(amount: number): void {
    this.shaking = Math.max(this.shaking, amount);
  }

  step(dt: number, still: boolean): void {
    this.now += dt;
    this.shaking = Math.max(0, this.shaking - dt * 2.6);
    const byHand = this.secondsAlone < HAND_SECONDS ? HAND_PACE : this.pace;
    for (const key of ["turn", "tilt", "distance"] as const) this.follow(key, still ? 1 : approach(byHand, dt));
    for (const key of ["x", "y", "z", "shiftX", "shiftY"] as const) this.follow(key, still ? 1 : approach(this.pace, dt));
    this.aim(still ? 0 : Math.sin(this.now * 60) * this.shaking * 0.12);
  }

  /** Dónde cae en la pantalla un punto de la isla, en píxeles. */
  project(x: number, y: number, z: number): { x: number; y: number } {
    this.projected.set(x, y, z).project(this.camera);
    return { x: (this.projected.x * 0.5 + 0.5) * this.size.width, y: (0.5 - this.projected.y * 0.5) * this.size.height };
  }

  private follow(key: keyof View, amount: number): void {
    this.view[key] += (this.goal[key] - this.view[key]) * amount;
  }

  private aim(jolt: number): void {
    const { turn, tilt, distance, x, y, z, shiftX, shiftY } = this.view;
    const out = Math.cos(tilt) * distance;
    this.camera.position.set(x + Math.sin(turn) * out, y + Math.sin(tilt) * distance, z + Math.cos(turn) * out);
    this.camera.lookAt(x, y + jolt, z);
    const { width, height } = this.size;
    this.camera.setViewOffset(width, height, shiftX, shiftY, width, height);
    this.camera.updateMatrixWorld();
  }

  /** Busca la distancia a la que la toma entra en el hueco libre. */
  private reframe(): void {
    if (!this.shot) return;
    const { width, height } = this.size;
    const free = this.free ?? { x: 0, y: 0, width, height };
    const byWidth = (this.shot.width * height) / (SPREAD * Math.max(1, free.width));
    const byHeight = (this.shot.height * height) / (SPREAD * Math.max(1, free.height));
    Object.assign(this.goal, this.shot.at, {
      tilt: this.shot.tilt,
      distance: clamp(Math.max(byWidth, byHeight), DISTANCE.min, DISTANCE.max),
      shiftX: width / 2 - (free.x + free.width / 2),
      shiftY: height / 2 - (free.y + free.height / 2),
    });
    if (this.started) return;
    // La primera toma arranca como el dibujo: a la misma distancia y en el mismo sitio. De ahí baja y gira.
    this.started = true;
    Object.assign(this.view, this.goal, FLAT_MAP_VIEW);
  }
}
