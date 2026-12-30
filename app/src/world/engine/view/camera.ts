// La cámara: gira alrededor de la isla y va de una toma a otra sin saltos. Quien mira manda: si la mueve con la mano, le
// hace caso enseguida, y por un rato nadie más la toca.
import { PerspectiveCamera, Vector3 } from "three";
import type { Rect } from "../../types.ts";
import { approach, clamp, lerp, turnBetween, type Point3 } from "../kit/math.ts";
import { DISTANCE, FIELD_OF_VIEW, frameDiscs, type Viewpoint } from "./framing.ts";
import type { RailView } from "./rail.ts";
import { FLAT_MAP_VIEW, type Shot } from "./shots.ts";

const TILT = { min: 0.26, max: 1.42 };

/** Qué tan rápido llega a la toma nueva. */
export const PACE = { slowest: 0.3, slow: 1.15, calm: 2.6 };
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
  /** Cuántos píxeles se corre la imagen, para que la isla quede en el hueco que dejan los paneles. */
  shiftX: number;
  shiftY: number;
}

/** Lo que mueve la mano, y lo que solo mueven las tomas. */
const HAND_KEYS = ["turn", "tilt", "distance"] as const;
const SHOT_KEYS = ["x", "y", "z", "shiftX", "shiftY"] as const;

/**
 * Un golpe entre la gente es uno solo: la imagen cae de una, vuelve, se pasa apenas y se queda quieta en medio segundo. Cuánto gira, en
 * radianes, a qué ritmo y qué tan rápido se apaga. De lejos, en cambio, la isla tiembla.
 */
const BLOW = { reach: 0.041, pace: 11, fades: 0.2 };

/**
 * Desde dónde empieza a dibujar: de lejos no hay nada más cerca, y entre la gente hay cabezas al lado de la cámara. Al despegar pasa pegada al
 * travesaño de la puerta: si lo dibujara, en un celular parado sería una barra negra que barre la pantalla.
 */
const NEAREST = { far: 5, onTheWay: 2.6, inside: 0.3 };

export class CameraRig {
  readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, NEAREST.far, 400);
  private readonly view: View = { ...FLAT_MAP_VIEW, distance: 90, x: 0, y: 0, z: 0, shiftX: 0, shiftY: 0 };
  private readonly goal: View = { ...this.view };
  private shot: Shot | null = null;
  private free: Rect | null = null;
  private size = { width: 1, height: 1 };
  private pace = PACE.calm;
  private now = 0;
  private touchedAt = -Infinity;
  private shaking = 0;
  /** El último golpe: cuándo fue, y de qué fuerza. */
  private struck = { at: -Infinity, amount: 0 };
  private started = false;
  /** Por dónde la lleva el riel, si va en uno. */
  private rail: RailView | null = null;
  private readonly eye = new Vector3();
  private readonly target = new Vector3();
  private readonly offset = new Vector3();
  private readonly projected = new Vector3();

  /** Desde dónde se mira ahora, y en qué pantalla. */
  get viewpoint(): Viewpoint {
    const { aspect } = this.camera;
    const { turn, tilt } = this.view;
    if (!this.rail || this.rail.weight === 0) return { turn, tilt, aspect };
    this.place();
    const { x, y, z } = this.eye.sub(this.target);
    return { turn: turn + turnBetween(turn, Math.atan2(x, z)), tilt: Math.atan2(y, Math.hypot(x, z)), aspect };
  }

  /** De qué lado. */
  get turn(): number {
    return this.viewpoint.turn;
  }

  /** Dónde está, si bajó a la isla y anda entre la gente. */
  get inside(): Point3 | null {
    return this.rail && this.rail.weight > 0.5 ? this.camera.position : null;
  }

  /** Hace cuánto que nadie la mueve. */
  get secondsAlone(): number {
    return this.now - this.touchedAt;
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
    this.camera.aspect = width / height;
  }

  /** El hueco libre de la pantalla, o null si está toda libre. */
  setFree(free: Rect | null): void {
    this.free = free;
  }

  show(shot: Shot, pace = PACE.calm): void {
    this.shot = shot;
    this.pace = pace;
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

  /** Un corte, como en el cine: ya está en la toma. */
  cut(): void {
    Object.assign(this.view, this.goal);
  }

  /** La sube al riel (rail.ts), o la baja con null. Lo que hacía sigue andando por debajo, y vuelve a verse cuando el riel afloja. */
  ride(rail: RailView | null): void {
    this.rail = rail;
  }

  /** Da la vuelta de a poco, sola. */
  drift(turn: number): void {
    this.goal.turn += turn;
  }

  /** Un golpe: algo pesado cayó. */
  shake(amount: number): void {
    this.shaking = Math.max(this.shaking, amount);
    this.struck = { at: this.now, amount };
  }

  step(dt: number, still: boolean): void {
    this.now += dt;
    this.shaking = Math.max(0, this.shaking - dt * 2.6);
    const handPace = this.secondsAlone < HAND_SECONDS ? HAND_PACE : this.pace;
    for (const key of HAND_KEYS) this.follow(key, still ? 1 : approach(handPace, dt));
    for (const key of SHOT_KEYS) this.follow(key, still ? 1 : approach(this.pace, dt));
    const inside = this.rail?.weight ?? 0;
    this.aim(still ? 0 : Math.sin(this.now * 60) * this.shaking * 0.12 * (1 - inside), still ? 0 : this.blow() * inside);
  }

  private blow(): number {
    const age = this.now - this.struck.at;
    return age > 2 ? 0 : BLOW.reach * this.struck.amount * Math.exp(-age / BLOW.fades) * Math.sin(age * BLOW.pace);
  }

  /** Dónde cae en la pantalla un punto de la isla, en píxeles. */
  project({ x, y, z }: Point3): { x: number; y: number } {
    this.projected.set(x, y, z).project(this.camera);
    return { x: (this.projected.x * 0.5 + 0.5) * this.size.width, y: (0.5 - this.projected.y * 0.5) * this.size.height };
  }

  private follow(key: keyof View, amount: number): void {
    this.view[key] += (this.goal[key] - this.view[key]) * amount;
  }

  /** Dónde está y qué mira: lo de la toma, y encima lo del riel según su peso. */
  private place(): void {
    const { turn, tilt, distance, x, y, z } = this.view;
    const out = Math.cos(tilt) * distance;
    this.eye.set(x + Math.sin(turn) * out, y + Math.sin(tilt) * distance, z + Math.cos(turn) * out);
    this.target.set(x, y, z);
    if (!this.rail || this.rail.weight === 0) return;
    const { eye, look, weight } = this.rail;
    // Se mezclan el lado y la distancia, y no el punto en el aire: de lejos avanza mucho y de cerca poco, y así se siente pareja.
    const from = this.eye.sub(this.target);
    const to = this.offset.subVectors(eye, look);
    const away = from.length() ** (1 - weight) * to.length() ** weight;
    this.eye.copy(from.normalize().lerp(to.normalize(), weight).setLength(away));
    this.eye.add(this.target.lerp(look, weight));
  }

  /** `jolt` sacude el punto que mira, y `blow` cabecea la cámara. */
  private aim(jolt: number, blow: number): void {
    this.place();
    const { camera, eye, target } = this;
    const { lens, weight } = this.rail ?? { lens: FIELD_OF_VIEW, weight: 0 };
    camera.position.copy(eye);
    camera.lookAt(target.x, target.y + jolt, target.z);
    camera.rotateX(blow);
    camera.fov = lerp(FIELD_OF_VIEW, lens, weight);
    camera.near = weight === 1 ? NEAREST.inside : weight > 0 ? NEAREST.onTheWay : NEAREST.far;
    const { width, height } = this.size;
    // En el riel la pantalla es toda suya: no hay paneles que esquivar.
    camera.setViewOffset(width, height, this.view.shiftX * (1 - weight), this.view.shiftY * (1 - weight), width, height);
    camera.updateMatrixWorld();
  }

  private reframe(): void {
    if (!this.shot) return;
    const { discs, target, tilt, turn = this.goal.turn } = this.shot;
    const { width, height } = this.size;
    const free = this.free ?? { x: 0, y: 0, width, height };
    const room = { width: Math.max(1, free.width) / height, height: Math.max(1, free.height) / height };
    const { distance, centerX, centerY } = frameDiscs(discs, target, { turn, tilt }, room);
    Object.assign(this.goal, target, {
      tilt,
      turn: this.view.turn + turnBetween(this.view.turn, turn),
      distance,
      shiftX: width / 2 + centerX * height - (free.x + free.width / 2),
      shiftY: height / 2 - centerY * height - (free.y + free.height / 2),
    });
    if (this.started) return;
    // La primera toma arranca como el dibujo, mirada desde el mismo lado. De ahí baja y gira hasta su lugar.
    this.started = true;
    Object.assign(this.view, this.goal, FLAT_MAP_VIEW);
  }
}
