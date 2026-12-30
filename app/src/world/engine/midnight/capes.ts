// Las capas de fin de año: negras por fuera, con el ruedo de oro y el forro del color de la ropa de cada quien. Son una sola tela repetida, y
// se arman recién esa noche.
//
// Cada una cuelga de los hombros y tiene cuatro nudos, del hombro al ruedo. Cada nudo sigue al de arriba con un poco de atraso: por eso un
// golpe de viento levanta primero el hombro y después el ruedo, y la tela pesa. La placa la dobla entera siguiendo los nudos, sin estirarla.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshDepthMaterial, MeshStandardMaterial, type Matrix4 } from "three";
import { luck, NEEDLE_LOCKS, SHOW, THUMPS, THUNDER } from "../../midnight-show.ts";
import { CROWD_LIMIT } from "../crowd/crowd.ts";
import type { Wrap } from "../crowd/figures.ts";
import type { Person } from "../crowd/person.ts";
import { EDGE_GLSL, type Edge } from "../kit/edge.ts";
import { clamp, lerp, smoothstep, turnBetween, type Point } from "../kit/math.ts";
import { patchShader } from "../kit/shader.ts";

/** Aparecen con la cámara lejos, y crecen en este rato: nadie las ve llegar. */
const ARRIVES = -30;
const PUT_ON_SECONDS = 0.8;

/** Hasta dónde llegan, de lo largo de la tela, el cuello parado y el hombro. De ahí para abajo cuelga. */
const COLLAR = 0.1;
const SHOULDER = 0.24;
/** El hombro, contado desde los pies y sin contar lo que estira la capa: a qué altura está y cuánto se abre a los costados y para atrás. */
const CUT = { height: 0.535, wide: 0.29, deep: 0.18, length: 0.51 };
/** Cuánto abraza, para cada lado, desde el medio de la espalda. En radianes. */
const WRAP = 1.8;
/** Una punta del ruedo va doblada hacia afuera, y ahí se ve el forro. Desde qué lugar del ruedo, y hasta qué altura del borde. */
const FLAP = { from: 0.22, up: 0.42 };
/** Lo que mide la media vuelta: con esto la tela se piensa como si estuviera estirada en una mesa. */
const HALF_ROUND = 0.62;

const f = (value: number): string => value.toFixed(4);

const CLOTH_GLSL = /* glsl */ `
attribute float brim;
attribute vec3 lining;
// Cuánto se corre cada nudo. Y en el último número: su compás, su largo, cuánto le falta para alcanzar a quien se da vuelta, y si abajo hay
// una falda.
attribute vec4 bend1;
attribute vec4 bend2;
attribute vec4 bend3;
attribute vec4 bend4;
uniform float uSince;

vec3 bendAt(float down) {
  float knot = min(down, 0.9999) * 4.0;
  vec3 above = knot < 1.0 ? vec3(0.0) : knot < 2.0 ? bend1.xyz : knot < 3.0 ? bend2.xyz : bend3.xyz;
  vec3 below = knot < 1.0 ? bend1.xyz : knot < 2.0 ? bend2.xyz : knot < 3.0 ? bend3.xyz : bend4.xyz;
  return mix(above, below, fract(knot));
}

// Un punto de la tela: x es la vuelta, de -1 a 1, e y, qué tan abajo, de 0 a 1.
vec3 capeAt(vec2 at) {
  float turn = at.x * ${f(WRAP)};
  vec3 outward = vec3(sin(turn), 0.0, -cos(turn));
  vec3 neck = outward * vec3(0.118, 0.0, 0.112) + vec3(0.0, 0.612, 0.0);
  if (at.y < ${f(COLLAR)}) {
    vec3 top = outward * vec3(0.168, 0.0, 0.165) + vec3(0.0, mix(0.705, 0.64, at.x * at.x), 0.0);
    return mix(top, neck, at.y / ${f(COLLAR)});
  }
  vec3 shoulder = outward * vec3(${f(CUT.wide)}, 0.0, ${f(CUT.deep)}) + vec3(0.0, ${f(CUT.height)}, 0.0);
  if (at.y < ${f(SHOULDER)}) {
    float over = (at.y - ${f(COLLAR)}) / ${f(SHOULDER - COLLAR)} * 1.5708;
    return vec3(mix(neck.x, shoulder.x, sin(over)), mix(neck.y, shoulder.y, 1.0 - cos(over)), mix(neck.z, shoulder.z, sin(over)));
  }
  float down = (at.y - ${f(SHOULDER)}) / ${f(1 - SHOULDER)};
  float beat = bend1.w;
  float piece = down / 8.0;
  vec3 place = shoulder;
  for (int i = 0; i < 8; i++) {
    float here = piece * (float(i) + 0.5);
    vec3 bend = bendAt(here);
    float force = min(length(bend.xz) + 0.6 * abs(bend.y), 1.5);
    // Una onda que baja: en calma respira apenas, y con viento flamea.
    float wave = 0.1 * sin(uSince * 3.1 + beat - 2.6 * here - 1.3 * at.x) + 0.3 * force * sin(uSince * 14.0 + beat * 2.0 - 8.0 * here + 3.5 * at.x);
    vec3 way = vec3(0.0, -1.0, 0.0) + outward * (0.21 + wave * here) + bend + vec3(cos(turn), 0.0, sin(turn)) * bend3.w * here;
    // Adentro está el cuerpo: contra él se apoya, y no lo atraviesa.
    way -= outward * min(dot(way, outward) - 0.03, 0.0);
    place += normalize(way) * piece * ${f(CUT.length)} * bend2.w;
  }
  // Lo de abajo no asoma: la tela pasa por afuera del cuerpo, y de la falda.
  float body = mix(0.235, mix(0.25, 0.345, bend4.w), smoothstep(0.42, 0.16, place.y));
  place += outward * max(0.0, body - dot(place, outward)) * smoothstep(0.0, 0.25, down);
  // Los pliegues nacen del hombro y se abren hacia el ruedo, que sube y baja con ellos.
  float pleat = cos(at.x * 15.0 + beat + 0.4 * sin(uSince * 0.9 + beat));
  return place + (outward * 0.032 + vec3(0.0, 0.013, 0.0)) * pleat * down * min(bend2.w, 1.0);
}

vec3 outOf(vec2 at) {
  vec3 across = capeAt(at + vec2(0.025, 0.0)) - capeAt(at - vec2(0.025, 0.0));
  vec3 down = capeAt(at + vec2(0.0, 0.02)) - capeAt(at - vec2(0.0, 0.02));
  return normalize(cross(across, down) + vec3(0.0, 0.0, -1e-6));
}

// La punta doblada se separa de la tela cuanto más lejos está de su doblez.
vec3 clothAt(vec3 at) {
  vec3 place = capeAt(at.xy);
  return at.z > 0.0 ? place + outOf(at.xy) * (0.006 + at.z * 0.55) : place;
}
`;

const PAINT_GLSL = /* glsl */ `
float trim = 1.0 - smoothstep(0.024, 0.031, vBrim);
diffuseColor.rgb = mix(gl_FrontFacing ? uCloth : vLining, uTrim, trim);
`;

/** El ruedo es de oro y brilla con la luz de atrás, más donde la tela se dobla; el forro la deja pasar. Lo negro es raso: la luz le corre por los
 * pliegues, y nada más. */
const SHINE_GLSL = /* glsl */ `
float turned = abs(normal.x);
vec3 lit = vLining * uThrough * (0.6 + 0.7 * turned) * mix(0.55, 1.15, smoothstep(0.16, 0.03, vBrim));
totalEmissiveRadiance += mix(gl_FrontFacing ? vec3(0.0) : lit, uTrim * uGleam * (0.55 + 1.1 * turned * turned), trim);
if (uEdge > 0.0) {
  vec3 toLight = normalize((viewMatrix * vec4(uEdgeFrom, 0.0)).xyz);
  float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float sheen = 0.9 * smoothstep(0.78, 0.98, grazing) + 0.05 * grazing * grazing;
  totalEmissiveRadiance += uEdgeColor * sheen * smoothstep(-0.6, 0.4, dot(normal, toLight)) * uEdge * (gl_FrontFacing ? 1.0 : 0.25);
}
`;

const VARYINGS = "varying float vBrim;\nvarying vec3 vLining;";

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
    const material = new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide });
    const uniforms = { uSince: this.since, uThrough: this.through, uGleam: this.gleam, uCloth: { value: new Color("#0D0B10") }, uTrim: { value: new Color("#F5C451") } };
    patchShader(material, {
      name: "rumbo-cape",
      uniforms: { ...uniforms, ...edge.uniforms },
      vertex: {
        common: `${VARYINGS}\n${CLOTH_GLSL}`,
        beginnormal_vertex: "objectNormal = outOf(position.xy) * normal.x;",
        begin_vertex: "transformed = clothAt(position);\nvBrim = brim;\nvLining = lining;",
      },
      fragment: {
        common: `${VARYINGS}\nuniform vec3 uCloth;\nuniform vec3 uTrim;\nuniform float uThrough;\nuniform float uGleam;\n${EDGE_GLSL.common}`,
        color_fragment: PAINT_GLSL,
        emissivemap_fragment: SHINE_GLSL,
      },
    });
    this.mesh = new InstancedMesh(shape, material, CROWD_LIMIT);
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

/** La sombra se calcula con otro material, que también tiene que doblar la tela. */
function shadowMaterial(since: { value: number }): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ side: DoubleSide });
  patchShader(material, { name: "rumbo-cape-shadow", uniforms: { uSince: since }, vertex: { common: CLOTH_GLSL, begin_vertex: "transformed = clothAt(position);" } });
  return material;
}

// ---------- El molde ----------

/** Un punto del molde: la vuelta, qué tan abajo va, cuánto está de su doblez, a cuánto queda del borde y de qué lado es. */
type Stitch = readonly [around: number, down: number, fold: number, brim: number, side: 1 | -1];

const AROUND = 24;
const ROWS = [0, 0.05, COLLAR, 0.14, 0.185, SHOULDER, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.88, 0.95, 1];
const FLAP_GRID = { along: 10, across: 6 };

/** Lo que cuelga, como si estuviera estirado en una mesa: a cuánto del medio de la espalda y a cuánto del hombro. */
const flat = (around: number, hang: number): readonly [number, number] => [around * HALF_ROUND, hang * CUT.length];

function capeShape(): BufferGeometry {
  const stitches: Stitch[] = [];
  const index: number[] = [];
  const weave = (columns: number, rows: number, stitch: (column: number, row: number) => Stitch): void => {
    const start = stitches.length;
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) stitches.push(stitch(column, row));
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const at = start + row * (columns + 1) + column;
        index.push(at, at + 1, at + columns + 1, at + columns + 1, at + 1, at + columns + 2);
      }
    }
  };
  weave(AROUND, ROWS.length - 1, (column, row) => {
    const around = (column / AROUND) * 2 - 1;
    const row1 = ROWS[row]!;
    const hang = Math.max(0, (row1 - SHOULDER) / (1 - SHOULDER));
    // Donde empieza la punta doblada, la tela termina en el doblez.
    const until = around <= FLAP.from ? 1 : lerp(1, FLAP.up, (around - FLAP.from) / (1 - FLAP.from));
    const [x, y] = flat(around, hang * until);
    const brim = Math.min(CUT.length - y, HALF_ROUND - Math.abs(x));
    return [around, row1 <= SHOULDER ? row1 : SHOULDER + hang * until * (1 - SHOULDER), 0, brim, 1];
  });
  const [from, to, tip] = [flat(FLAP.from, 1), flat(1, FLAP.up), flat(1, 1)];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const along = [(to[0] - from[0]) / length, (to[1] - from[1]) / length] as const;
  weave(FLAP_GRID.along, FLAP_GRID.across, (column, row) => {
    const share = column / FLAP_GRID.along;
    const out1 = row / FLAP_GRID.across;
    const x = lerp(lerp(from[0], to[0], share), tip[0], out1);
    const y = lerp(lerp(from[1], to[1], share), tip[1], out1);
    // Doblar es espejar en la línea del doblez.
    const run = (x - from[0]) * along[0] + (y - from[1]) * along[1];
    const [footX, footY] = [from[0] + along[0] * run, from[1] + along[1] * run];
    const brim = Math.min(CUT.length - y, HALF_ROUND - x);
    const [mirroredX, mirroredY] = [2 * footX - x, 2 * footY - y];
    return [mirroredX / HALF_ROUND, SHOULDER + (mirroredY / CUT.length) * (1 - SHOULDER), Math.hypot(x - footX, y - footY), brim, -1];
  });
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(Float32Array.from(stitches.flatMap(([around, down, fold]) => [around, down, fold])), 3));
  shape.setAttribute("normal", new BufferAttribute(Float32Array.from(stitches.flatMap(([, , , , side]) => [side, 0, 0])), 3));
  shape.setAttribute("brim", new BufferAttribute(Float32Array.from(stitches.map(([, , , brim]) => brim)), 1));
  shape.setIndex(index);
  return shape;
}
