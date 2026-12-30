// Los fuegos: los cohetes que suben de la isla y lo que abren arriba. La partitura es ../../midnight-show.ts; acá está cómo se
// ve cada uno. Son todos dorados: del blanco del estallido al oro, y del oro a la brasa.
import { Color, Euler, Group, Matrix3, Matrix4, Sprite, SpriteMaterial, Vector3, type InstancedBufferGeometry, type IUniform, type Texture } from "three";
import { dimAt, FLIGHTS, isInTheAir, LAST_BURST, lightOf, luck, SHOW, type Burst, type BurstKind } from "../../midnight-show.ts";
import { Board } from "../kit/board.ts";
import { GLOW } from "../kit/materials.ts";
import { clamp, lerp, smoothstep, TAU, type Point3 } from "../kit/math.ts";
import { fraction } from "../kit/random.ts";
import { Smoke } from "./smoke.ts";
import { createStreaks, setShare, streakShape, type Aim, type Streaks, type StreakLook } from "./streaks.ts";

/** El cielo que queda arriba de la isla, en unidades de la isla y mirado de frente. */
export interface SkyRoom {
  /** A cuánto del medio están los bordes de la pantalla. */
  half: number;
  /** Entre qué alturas se abren. */
  low: number;
  high: number;
  /** Cuánto se agrandan: en un celular el cielo es angosto. */
  scale: number;
}

/** Direcciones repartidas en una esfera, sin filas y en desorden: con las primeras treinta ya se ve redonda. */
function sphere(count: number, speed: (i: number) => number): Aim[] {
  return Array.from({ length: count }, (_, i) => {
    const up = 1 - 2 * fraction(i * 0.7548777 + 0.21);
    const turn = fraction(i * 0.5698403) * TAU;
    const out = Math.sqrt(1 - up * up);
    const fast = speed(i);
    return [Math.cos(turn) * out * fast, up * fast, Math.sin(turn) * out * fast, luck(i)] as const;
  });
}

/** Un aro, y adentro otro más chico: el de la brújula. */
const ring = (count: number): Aim[] =>
  Array.from({ length: count }, (_, i) => {
    const isInner = i % 4 === 3;
    const turn = fraction(i * 0.61803) * TAU;
    const fast = isInner ? 0.5 : 0.97 + 0.05 * luck(i);
    return [Math.cos(turn) * fast, Math.sin(turn) * fast, 0.04 * (luck(i + 9) - 0.5), luck(i)] as const;
  });

/** Pocos brazos gordos, abiertos hacia arriba, y chispas sueltas alrededor. */
const palm = (arms: number): Aim[] =>
  Array.from({ length: arms }, (_, i) => {
    const turn = i * 2.39996;
    const up = 0.15 + 0.75 * luck(i + 3);
    const out = Math.sqrt(1 - up * up);
    const fast = 0.82 + 0.3 * luck(i);
    return [Math.cos(turn) * out * fast, up * fast, Math.sin(turn) * out * fast, luck(i)] as const;
  });

interface Kind {
  sparks: readonly Aim[];
  pieces: number;
  pieceSeconds: number;
  width: number;
  /** Cuánto titila la estela, de 0 a 1: el brillo del oro que se deshace. */
  glitter: number;
}

const KINDS: Record<BurstKind, Kind> = {
  willow: { sparks: sphere(220, (i) => 0.5 + 0.55 * luck(i + 40)), pieces: 14, pieceSeconds: 0.09, width: 0.09, glitter: 0.7 },
  palm: { sparks: palm(26), pieces: 14, pieceSeconds: 0.06, width: 0.26, glitter: 0.35 },
  ball: { sparks: sphere(170, (i) => 0.88 + 0.16 * luck(i + 7)), pieces: 7, pieceSeconds: 0.055, width: 0.12, glitter: 0.2 },
  ring: { sparks: ring(110), pieces: 6, pieceSeconds: 0.05, width: 0.14, glitter: 0.15 },
};

const HOT = new Color("#FFF4D6");
const GOLD = new Color("#FFC04D");
const EMBER = new Color("#D9480F");

const PLACE_GLSL = /* glsl */ `
uniform vec3 uCenter;
uniform mat3 uTurn;
uniform float uReach;
uniform float uDrag;
uniform float uFall;
// Sale rápido, el aire la frena y después cae pareja.
vec3 placeAt(float age) {
  float slowed = 1.0 - exp(-uDrag * age);
  vec3 at = uCenter + uTurn * aim.xyz * uReach * slowed;
  at.y -= uFall * (age - slowed / uDrag);
  return at;
}
`;

const SHINE_GLSL = /* glsl */ `
uniform float uLasts;
uniform float uGlitter;
uniform float uLeft;
uniform vec3 uHot;
uniform vec3 uGold;
uniform vec3 uEmber;
vec4 shineAt(float age, float back) {
  float life = age / (uLasts * mix(0.74, 1.0, aim.w));
  vec3 color = mix(uHot, uGold, smoothstep(0.0, 0.16, life + back * 0.12));
  color = mix(color, uEmber, smoothstep(0.45, 1.0, life + back * 0.4) * 0.85);
  float light = (1.0 - smoothstep(0.62, 1.0, life)) * pow(1.0 - back, 1.5);
  // Titila de a pedacitos y muy rápido: no es un destello, es polvo de oro.
  float spark = luckOf(piece + floor(uAge * 22.0) * 0.37);
  light *= mix(1.0, step(0.42, spark) * 1.5, uGlitter * smoothstep(0.12, 0.4, life));
  return vec4(color, light * uLeft);
}
`;

const AGE_GLSL = "float ageNow() { return uAge; }";

/** El cohete: sube frenando, con su estela, y va soltando chispas que caen. */
const ROCKET: readonly Aim[] = [
  [0, 0, 0, 0],
  ...Array.from({ length: 26 }, (_, i) => [luck(i) - 0.5, luck(i + 50) - 0.7, luck(i + 90) - 0.5, 0.04 + 0.94 * fraction(i * 0.61803)] as const),
];
const ROCKET_LOOK = { pieces: 12, pieceSeconds: 0.035, width: 0.17 };
/** El último sube solo y despacio, cuando todos creen que ya terminó: más gordo, con la estela más larga, y hace una curva. */
const LONE_ROCKET = { pieceSeconds: 0.06, width: 0.32 };
export const isLone = ({ at }: Burst): boolean => at === LAST_BURST;

const ROCKET_PLACE_GLSL = /* glsl */ `
uniform vec3 uFrom;
uniform vec3 uTo;
uniform float uCurve;
vec3 climbAt(float age) {
  float share = clamp(age / uRise, 0.0, 1.0);
  vec3 at = mix(uFrom, uTo, 1.0 - (1.0 - share) * (1.0 - share));
  at.x = mix(at.x, mix(uFrom.x, uTo.x, share * share), uCurve);
  at.x += sin(share * 9.0 + uFrom.x) * 0.12 * share;
  return at;
}
vec3 placeAt(float age) {
  if (aim.w == 0.0) return climbAt(age);
  vec3 at = climbAt(aim.w * uRise) + aim.xyz * 1.5 * age;
  at.y -= 1.9 * age * age;
  return at;
}
`;
const ROCKET_AGE_GLSL = "uniform float uRise;\nfloat ageNow() { return uAge - aim.w * uRise; }";
const ROCKET_SHINE_GLSL = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uGold;
uniform vec3 uEmber;
vec4 shineAt(float age, float back) {
  bool isHead = aim.w == 0.0;
  float gone = isHead ? smoothstep(uRise, uRise + 0.12, age) : smoothstep(0.1, 0.7, age);
  float light = (1.0 - gone) * pow(1.0 - back, 1.6) * (isHead ? 1.1 : 0.55 * step(0.4, luckOf(floor(uAge * 20.0))));
  return vec4(mix(uHot, mix(uGold, uEmber, back), smoothstep(0.0, 0.35, back)), light);
}
`;

const colors = { uHot: { value: HOT }, uGold: { value: GOLD }, uEmber: { value: EMBER } };

/** La luz que da un fuego sobre la isla: nace casi blanca y se enfría como sus chispas. Cada color, y a los cuántos segundos llega. */
const COOLING = { born: new Color("#FFE3A6"), gold: new Color("#FFB347"), ember: new Color("#E88F36"), goldAt: 0.4, emberAt: 1.2 };

const cooled = new Color();

/** De dónde sale la luz de los fuegos: el promedio de los que están ardiendo, cada uno según lo que alumbra. */
export interface FireLight {
  /** Cuánta hay en total. Con cero, no arde ninguno. */
  share: number;
  center: Vector3;
  color: Color;
}

/** Un fuego de la partitura: su cohete, su fogonazo y sus chispas. */
class Firework {
  readonly objects: (Streaks | Sprite)[];
  readonly burst: Burst;
  private readonly sparks: Streaks;
  private readonly rocket: Streaks | null;
  private readonly flash: Sprite;
  readonly center = new Vector3();
  readonly reach = { value: 1 };
  private readonly from = new Vector3();

  /** `left`: cuánto queda de sus chispas. En el falso final se apagan todas a la vez. */
  constructor(burst: Burst, index: number, shapes: Record<BurstKind, InstancedBufferGeometry>, rocket: InstancedBufferGeometry, glow: Texture, left: IUniform<number>) {
    this.burst = burst;
    const kind = KINDS[burst.kind];
    const flight = FLIGHTS[burst.kind];
    const turn = new Euler((luck(index) - 0.5) * (burst.kind === "palm" ? 0.5 : 1.2), luck(index + 20) * TAU, (luck(index + 60) - 0.5) * 0.9);
    const shared = { uCenter: { value: this.center }, ...colors };
    const look: StreakLook = {
      ...kind,
      age: AGE_GLSL,
      place: PLACE_GLSL,
      shine: SHINE_GLSL,
      uniforms: {
        ...shared,
        uTurn: { value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(burst.kind === "ring" ? new Euler(turn.x, turn.z, 0) : turn)) },
        uReach: this.reach,
        uDrag: { value: flight.drag },
        uFall: { value: flight.fall },
        uLasts: { value: flight.lasts },
        uGlitter: { value: kind.glitter },
        uLeft: left,
      },
    };
    this.sparks = createStreaks(shapes[burst.kind], look);
    this.rocket = burst.rise > 0 ? createStreaks(rocket, this.rocketLook()) : null;
    this.flash = new Sprite(new SpriteMaterial({ map: glow, color: "#FFE3A6", ...GLOW }));
    this.flash.renderOrder = 4;
    this.objects = [this.sparks, this.flash, ...(this.rocket ? [this.rocket] : [])];
    for (const object of this.objects) object.visible = false;
  }

  place({ half, low, high, scale }: SkyRoom, depth: number, from: Point3): void {
    const { x, y, size, kind } = this.burst;
    this.center.set(x * half, lerp(low, high, y), depth);
    this.from.set(from.x, from.y, from.z);
    const [small, big] = FLIGHTS[kind].reach;
    this.reach.value = lerp(small, big, size) * scale;
    this.flash.position.copy(this.center);
  }

  /** Suma lo suyo a la luz de todos: cuánta da, desde dónde y de qué color. */
  addLight(since: number, sum: FireLight): void {
    const age = since - this.burst.at;
    const share = lightOf(this.burst, since);
    if (share < 0.001) return;
    sum.share += share;
    sum.center.addScaledVector(this.center, share);
    cooled.copy(COOLING.born).lerp(COOLING.gold, clamp(age / COOLING.goldAt, 0, 1));
    cooled.lerp(COOLING.ember, smoothstep(COOLING.goldAt, COOLING.emberAt, age));
    sum.color.r += cooled.r * share;
    sum.color.g += cooled.g * share;
    sum.color.b += cooled.b * share;
  }

  step(since: number): void {
    const { at, rise, size } = this.burst;
    const age = since - at;
    this.sparks.visible = age >= 0 && isInTheAir(this.burst, since);
    this.sparks.material.uniforms.uAge!.value = age;
    if (this.rocket) {
      this.rocket.visible = age >= -rise && age < 0.9;
      this.rocket.material.uniforms.uAge!.value = age + rise;
    }
    // El fogonazo queda en el lugar: alumbra lo que estalla, y no la pantalla.
    this.flash.visible = age >= 0 && age < 0.8;
    if (!this.flash.visible) return;
    this.flash.material.opacity = 0.85 * Math.min(1, age / 0.04) * Math.exp(-age / 0.17);
    this.flash.scale.setScalar(this.reach.value * (0.5 + 0.5 * size) * (0.7 + age));
  }

  private rocketLook(): StreakLook {
    const { rise } = this.burst;
    const isAlone = isLone(this.burst);
    return {
      ...ROCKET_LOOK,
      ...(isAlone && LONE_ROCKET),
      age: ROCKET_AGE_GLSL,
      place: ROCKET_PLACE_GLSL,
      shine: ROCKET_SHINE_GLSL,
      uniforms: { uFrom: { value: this.from }, uTo: { value: this.center }, uRise: { value: rise }, uCurve: { value: Number(isAlone) }, ...colors },
    };
  }
}

const UP = new Vector3(0, 1, 0);

export class Fireworks {
  readonly object = new Group();
  readonly light: FireLight = { share: 0, center: new Vector3(), color: new Color() };
  private readonly shapes: Record<BurstKind, InstancedBufferGeometry>;
  private readonly rocket = streakShape(ROCKET, ROCKET_LOOK.pieces);
  private readonly works: Firework[];
  private readonly smoke = new Smoke();
  private readonly left = { value: 1 };

  constructor() {
    const shapeOf = (kind: BurstKind) => streakShape(KINDS[kind].sparks, KINDS[kind].pieces);
    this.shapes = { willow: shapeOf("willow"), palm: shapeOf("palm"), ball: shapeOf("ball"), ring: shapeOf("ring") };
    const glow = glowTexture();
    this.works = SHOW.map((burst, i) => new Firework(burst, i, this.shapes, this.rocket, glow, this.left));
    this.object.add(this.smoke.object, ...this.works.flatMap(({ objects }) => objects));
  }

  /** Dónde se abren, según lo que entra en la pantalla. `launchFrom` dice de qué punto de la isla sale cada uno. */
  fit(room: SkyRoom, launchFrom: (index: number, burst: Burst) => Point3): void {
    this.works.forEach((work, i) => work.place(room, -9 - 5 * luck(i + 5), launchFrom(i, SHOW[i]!)));
  }

  /** Cuántas chispas se dibujan, de 0 a 1: en una máquina lenta, menos. */
  setShare(share: number): void {
    for (const shape of [...Object.values(this.shapes), this.rocket]) setShare(shape, share);
    this.smoke.setShare(share);
  }

  step(since: number): void {
    this.left.value = 1 - dimAt(since);
    for (const work of this.works) work.step(since);
    const { light } = this;
    light.share = 0;
    light.center.set(0, 0, 0);
    light.color.setRGB(0, 0, 0);
    for (const work of this.works) work.addLight(since, light);
    this.smoke.step(since, this.works, light.share > 0 ? cooled.copy(light.color).multiplyScalar(1 / light.share) : COOLING.ember);
    if (light.share === 0) return;
    light.center.divideScalar(light.share).applyAxisAngle(UP, this.object.rotation.y);
    light.color.multiplyScalar(1 / light.share);
  }

  /** Todos a la vez, apagados: es para que la placa los prepare. */
  showAll(): void {
    for (const { objects } of this.works) for (const object of objects) object.visible = true;
    this.smoke.showAll();
  }
}

function glowTexture(): Texture {
  return new Board(128, 128).draw((context) => {
    const glow = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, "rgba(255, 255, 255, 1)");
    glow.addColorStop(0.12, "rgba(255, 255, 255, 0.55)");
    glow.addColorStop(0.4, "rgba(255, 255, 255, 0.12)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 128, 128);
  }).texture;
}
