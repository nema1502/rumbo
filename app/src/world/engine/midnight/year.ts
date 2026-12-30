// El año escrito en luces, como en un castillo de fuegos: cada cifra es un montón de focos (../../midnight-letters.ts) que
// arden y gotean chispas.
import { Color, Group, type IUniform } from "three";
import { APART, type Dot, type Lettering } from "../../midnight-letters.ts";
import { DIGITS_AT, WRITE_SECONDS } from "../../midnight-show.ts";
import { fraction } from "../kit/random.ts";
import { Lamps, type Lamp } from "./lamps.ts";
import { createStreaks, setShare, streakShape, type Aim, type Streaks } from "./streaks.ts";

/** Cada cifra se prende como una mecha: de izquierda a derecha y de abajo hacia arriba. */
const litAt = ({ x, y, digit }: Dot, start: number): number => DIGITS_AT[digit]! + WRITE_SECONDS * Math.min(1, Math.max(0, (x - start) * 1.1 + (y + 0.5) * 0.35));

const DRIP_AGE_GLSL = /* glsl */ `
uniform float uDensity;
// Cae, se apaga y vuelve a salir de otro foco, cada una a su ritmo.
float ageNow() {
  float lasts = 1.0 + 0.7 * aim.w;
  float lit = aim.z;
  float turns = (uAge - lit) / lasts + aim.w * 7.0;
  if (uAge < lit || luckOf(floor(turns)) > uDensity) return -1.0;
  return min(fract(turns) * lasts, uAge - lit);
}
`;
const DRIP_PLACE_GLSL = /* glsl */ `
vec3 placeAt(float age) {
  float aside = (luckOf(3.0) - 0.5) * 0.12;
  return vec3(aim.x + aside * age, aim.y + 0.04 * age - 0.16 * age * age, 0.0);
}
`;
const DRIP_SHINE_GLSL = /* glsl */ `
uniform vec3 uGold;
uniform vec3 uEmber;
vec4 shineAt(float age, float back) {
  float light = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.55, 1.15, age)) * (1.0 - back);
  return vec4(mix(uGold, uEmber, smoothstep(0.1, 0.9, age + back * 0.4)), light * step(0.3, luckOf(floor(uAge * 24.0))));
}
`;

export class Year {
  readonly object = new Group();
  readonly width: number;
  private readonly lamps: Lamps;
  private readonly drips: Streaks;
  private readonly density: IUniform<number> = { value: 0 };

  constructor({ dots, width }: Lettering) {
    this.width = width;
    const starts = DIGITS_AT.map((_, digit) => Math.min(...dots.filter((dot) => dot.digit === digit).map(({ x }) => x)));
    const lamps = dots.map((dot): Lamp => ({ x: dot.x, y: dot.y, z: 0, on: 1e4, off: 1e4, again: litAt(dot, starts[dot.digit]!) }));
    this.lamps = new Lamps(lamps, APART * 2.5);
    const some = dots.map((dot, i) => [dot, fraction(i * 0.61803)] as const).sort((a, b) => a[1] - b[1]);
    const drips = some.slice(0, 260).map(([dot, luck]): Aim => [dot.x, dot.y, litAt(dot, starts[dot.digit]!), luck]);
    this.drips = createStreaks(streakShape(drips, 3), {
      age: DRIP_AGE_GLSL,
      place: DRIP_PLACE_GLSL,
      shine: DRIP_SHINE_GLSL,
      pieces: 3,
      pieceSeconds: 0.05,
      width: 0.011,
      uniforms: { uDensity: this.density, uGold: { value: new Color("#FFD27A") }, uEmber: { value: new Color("#E0560F") } },
    });
    this.object.add(this.lamps.points, this.drips);
  }

  setShare(share: number): void {
    setShare(this.drips.geometry, share);
  }

  /** `dripping`: cuánto gotea, de 0 a 1. `share` y `sweep`, lo de sus focos (lamps.ts). */
  step(since: number, dripping: number, share = 1, sweep = 1): void {
    this.lamps.step(since, share, sweep);
    this.density.value = dripping;
    this.drips.visible = dripping > 0 && since > DIGITS_AT[0]!;
    this.drips.material.uniforms.uAge!.value = since;
  }
}
