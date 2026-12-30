// Las capas de fin de año: negras por fuera, con el ruedo de oro y el forro del color de la ropa de cada quien. Son una sola tela repetida, y
// se arman recién esa noche.
//
// Cada una cuelga de los hombros y tiene cuatro nudos, del hombro al ruedo. Cada nudo sigue al de arriba con un poco de atraso: por eso un
// golpe de viento levanta primero el hombro y después el ruedo, y la tela pesa. La placa la dobla entera siguiendo los nudos, sin estirarla
// (cape-cloth.ts).
import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, type Matrix4 } from "three";
import { NEEDLE_LOCKS, SHOW, THUMPS, THUNDER } from "../../midnight-show.ts";
import { CROWD_LIMIT } from "../crowd/crowd.ts";
import type { Wrap } from "../crowd/figures.ts";
import type { Person } from "../crowd/person.ts";
import type { Edge } from "../kit/edge.ts";
import { clamp, smoothstep, turnBetween, type Point } from "../kit/math.ts";
import { capeShape, clothMaterial, shadowMaterial } from "./cape-cloth.ts";

/** Aparecen con la cámara lejos, y crecen en este rato: nadie las ve llegar. */
const ARRIVES = -30;
const PUT_ON_SECONDS = 0.8;

/** Lo que se sabe de la capa de cada persona: cuánto la tiene puesta, dónde va cada nudo (x, y, z) y a qué velocidad. */
interface Cloth {
  worn: number;
  bends: Float32Array;
  speeds: Float32Array;
  /** Cuánto le falta para alcanzar a quien se da vuelta. */
  twist: number;
  heading: number;
  beat: number;
}

const KNOTS = 4;
/** Qué tan rápido sigue cada nudo al de arriba, y cuánto se pasa de largo. */
const FOLLOWS = { pace: 25, drag: 0.5 };
/** Pasos más largos que esto se parten: el resorte se descontrolaría. */
const LONGEST_STEP = 1 / 60;
/** Cuánto tira para atrás al caminar, y cuánto la levanta caer o la estira saltar. */
const TRAIL = 0.34;
const AIR = { rising: 0.16, falling: 0.36, most: 1.15 };

/** Los golpes de la noche: el trueno y el último vienen del cielo de adelante, y la aguja, del medio de la plaza. */
const BLOWS = THUMPS.map((at) => (at === NEEDLE_LOCKS ? { at, from: { x: 0, z: 0 }, force: 1.9 } : { at, from: { x: 0, z: -15 }, force: 2.7 }));
const BLOW_FADES = 0.42;
/** A cada fuego de los costados le sigue su trueno, más chico, que empuja desde su lado. */
const SMALL_BLOWS = SHOW.filter(({ x }) => x !== 0).map(({ at, x, size }) => ({ at: at + 0.26 + 0.24 * size, push: -Math.sign(x) * size * 0.75 }));

export class Capes implements Wrap {
  readonly mesh: InstancedMesh;
  private readonly cloths = new WeakMap<Person, Cloth>();
  private readonly bends: InstancedBufferAttribute[];
  private readonly linings: InstancedBufferAttribute;
  private readonly since = { value: 0 };
  private readonly through = { value: 0 };
  private readonly gleam = { value: 0 };
  /** Cuánto pasó desde la última vez que se dibujó. Si en el medio saltó de lugar, no se mueve: ya está como tiene que estar. */
  private dt = 0;
  private hasJumped = true;
  private used = 0;
  /** El viento que les toca a todos por igual. */
  private wind: Point = { x: 0, z: 0 };

  /** `edge` es el contorno de la isla: la capa se dibuja con la misma luz. */
  constructor(edge: Edge) {
    const shape = capeShape();
    const each = (name: string, size: number): InstancedBufferAttribute => {
      const attribute = new InstancedBufferAttribute(new Float32Array(CROWD_LIMIT * size), size).setUsage(DynamicDrawUsage);
      shape.setAttribute(name, attribute);
      return attribute;
    };
    this.bends = Array.from({ length: KNOTS }, (_, i) => each(`bend${i + 1}`, 4));
    this.linings = each("lining", 3);
    const { since, through, gleam } = this;
    this.mesh = new InstancedMesh(shape, clothMaterial({ uSince: since, uThrough: through, uGleam: gleam }, edge), CROWD_LIMIT);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.customDepthMaterial = shadowMaterial(this.since);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** `light` es cuánta luz viene de atrás. */
  step(since: number, light: number): void {
    const passed = since - this.since.value;
    this.hasJumped ||= passed < 0 || passed > 0.5;
    this.dt = this.hasJumped ? 0 : this.dt + passed;
    this.since.value = since;
    this.through.value = 0.05 + 0.11 * light;
    this.gleam.value = 0.12 + 0.3 * light;
    this.wind = windAt(since);
  }

  begin(): void {
    this.used = 0;
  }

  wornBy(person: Person): number {
    if (person.role !== "inside" || this.since.value < ARRIVES) return 0;
    const cloth = this.clothOf(person);
    cloth.worn = this.hasJumped ? 1 : Math.min(1, cloth.worn + this.dt / PUT_ON_SECONDS);
    return smoothstep(0, 1, cloth.worn);
  }

  put(person: Person, body: Matrix4, worn: number): void {
    const cloth = this.clothOf(person);
    this.move(cloth, person);
    const n = this.used++;
    this.mesh.setMatrixAt(n, body);
    // Los nudos están dichos en la isla, y la tela, en el cuerpo de quien la lleva.
    const [sin, cos] = [Math.sin(person.heading), Math.cos(person.heading)];
    const last = [cloth.beat, worn * (person.look.wheelchair ? 0.6 : 1), cloth.twist, Number(person.look.skirt)];
    this.bends.forEach((attribute, knot) => {
      const [x, y, z] = [cloth.bends[knot * 3]!, cloth.bends[knot * 3 + 1]!, cloth.bends[knot * 3 + 2]!];
      attribute.setXYZW(n, x * cos - z * sin, y, x * sin + z * cos, last[knot]!);
    });
    const { r, g, b } = colorOf(person.look.top);
    this.linings.setXYZ(n, r, g, b);
  }

  end(): void {
    this.dt = 0;
    this.hasJumped = false;
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const attribute of [...this.bends, this.linings]) attribute.needsUpdate = true;
  }

  /** Una sola, a la vista: la placa la prepara antes de que haga falta. */
  showOne(): void {
    this.mesh.count = 1;
    this.mesh.visible = true;
  }

  private clothOf(person: Person): Cloth {
    const known = this.cloths.get(person);
    if (known) return known;
    const cloth = { worn: 0, bends: new Float32Array(KNOTS * 3), speeds: new Float32Array(KNOTS * 3), twist: 0, heading: person.heading, beat: person.lane * 14 };
    this.cloths.set(person, cloth);
    return cloth;
  }

  /** El viento, lo que camina y lo que salta tiran del primer nudo. Los demás siguen al de arriba. */
  private move(cloth: Cloth, person: Person): void {
    const { x, z } = this.windOn(person);
    const falling = person.lift > 0 ? -person.liftSpeed : 0;
    const pull = [
      x - Math.sin(person.heading) * person.speed * TRAIL,
      Math.min(AIR.most, falling * (falling > 0 ? AIR.falling : AIR.rising)),
      z - Math.cos(person.heading) * person.speed * TRAIL,
    ];
    if (this.hasJumped) {
      for (let i = 0; i < KNOTS * 3; i++) cloth.bends[i] = pull[i % 3]!;
      cloth.speeds.fill(0);
      cloth.twist = 0;
    }
    const steps = Math.ceil(this.dt / LONGEST_STEP);
    for (let step = 0; step < steps; step++) flow(cloth, pull, this.dt / steps);
    if (this.dt > 0) {
      const turning = clamp(-turnBetween(cloth.heading, person.heading) / this.dt, -8, 8) * 0.16;
      cloth.twist += (turning - cloth.twist) * (1 - Math.exp(-9 * this.dt));
    }
    cloth.heading = person.heading;
  }

  private windOn({ x, z }: Point): Point {
    const wind = { ...this.wind };
    for (const { at, from, force } of BLOWS) {
      const age = this.since.value - at;
      if (age < 0 || age > 4) continue;
      const blow = force * Math.min(1, age / 0.05) * Math.exp(-age / BLOW_FADES);
      const away = Math.max(0.5, Math.hypot(x - from.x, z - from.z));
      wind.x += ((x - from.x) / away) * blow;
      wind.z += ((z - from.z) / away) * blow;
    }
    return wind;
  }
}

function flow({ bends, speeds }: Cloth, pull: readonly number[], dt: number): void {
  const { pace, drag } = FOLLOWS;
  for (let i = 0; i < KNOTS * 3; i++) {
    const wanted = i < 3 ? pull[i]! : bends[i - 3]!;
    speeds[i]! += ((wanted - bends[i]!) * pace * pace - speeds[i]! * 2 * drag * pace) * dt;
    bends[i]! += speeds[i]! * dt;
  }
}

/** El aire de esa noche: una brisa pareja que crece con la cuenta, se corta en lo negro, y después el empujón de cada fuego. */
function windAt(since: number): Point {
  const isHeld = since >= -0.5 && since < THUNDER;
  const strength = isHeld ? 0 : 0.16 + 0.2 * smoothstep(-10, -1, since) * Number(since < 0);
  const gust = 1 + 0.35 * Math.sin(since * 0.9) + 0.2 * Math.sin(since * 2.3 + 1);
  let push = 0;
  for (const { at, push: force } of SMALL_BLOWS) {
    const age = since - at;
    if (age > 0 && age < 3) push += force * Math.min(1, age / 0.08) * Math.exp(-age / 0.4);
  }
  return { x: strength * gust * 0.6 + push, z: strength * gust };
}

const colors = new Map<string, Color>();

/** El forro es de raso: el color de su ropa, un poco más hondo. */
function colorOf(hex: string): Color {
  const known = colors.get(hex);
  if (known) return known;
  const color = new Color(hex);
  const { h, s, l } = color.getHSL({ h: 0, s: 0, l: 0 });
  color.setHSL(h, Math.min(1, s * 1.25), l * 0.92);
  colors.set(hex, color);
  return color;
}
