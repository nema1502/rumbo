// El polvo que brilla donde en la otra isla hay mar. La mayoría gira en un anillo alrededor del asteroide, más rápido
// adentro que afuera, como los de verdad; el resto está suelto, más abajo. Cada granito tiene su altura: al girar la
// cámara unos se corren más que otros, y se ve que abajo no hay nada.
import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector2, type WebGLRenderer } from "three";
import { FIELD_GLSL, type WorldUniforms } from "../../ground/glsl.ts";
import { GLOW } from "../../kit/materials.ts";
import { TAU } from "../../kit/math.ts";
import { between } from "../../kit/random.ts";
import { RIPPLES_GLSL, type Ripples } from "../ripples.ts";

const RING_GRAINS = 1900;
const LOOSE_GRAINS = 420;
/** Manchones grandes y casi transparentes: de lejos, el anillo es una cinta de bruma. */
const HAZE = 340;
/** Uno de cada cuatro es dorado. */
const GOLDEN_SHARE = 0.25;
/** Entre qué distancias del centro va el anillo. Adentro empieza donde llega la tierra más grande. */
export const RING = { from: 12.9, to: 18.5 };

const VERTEX = /* glsl */ `
${FIELD_GLSL}
${RIPPLES_GLSL}
// El tamaño, en qué momento le toca brillar y cuánto tira al dorado.
attribute vec3 look;
uniform float uPixels;
varying float vGlow;
varying float vWarm;
varying float vHaze;
varying float vClose;

// Cuánto lo enciende una onda que pasa.
float waveAt(vec2 place) {
  float wave = 0.0;
  for (int i = 0; i < RIPPLES; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.z < 0.0) continue;
    float away = length(place - ripple.xy) - ripple.z * ripple.w;
    wave = max(wave, (1.0 - smoothstep(0.0, 0.9, abs(away))) * (1.0 - ripple.z));
  }
  return wave;
}

void main() {
  // Vienen dichos con su ángulo, su altura y a cuánto están del centro.
  float angle = position.x + uTime * 0.55 / position.z;
  vec3 at = vec3(sin(angle) * position.z, position.y, cos(angle) * position.z);
  float wave = waveAt(at.xz);
  at.y += wave * 0.9;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * seen;
  // Cada uno titila a su ritmo, y cada tanto da un destello corto.
  float beat = 0.5 + 0.5 * sin(uTime * (0.7 + look.y) + look.y * 40.0);
  vHaze = step(1.0, look.x);
  float glint = pow(beat, 14.0) * (1.0 - vHaze);
  // Sobre la tierra no se posa.
  float outside = 1.0 - smoothstep(-0.9, -0.4, fieldAt(at.xz).r) * step(-1.2, at.y);
  vGlow = (0.5 + 0.5 * beat + glint + wave * 4.0) * outside;
  vWarm = look.z;
  float swell = 1.0 + glint + wave * 2.5 * (1.0 - vHaze);
  float pixels = look.x * swell * uPixels * projectionMatrix[1][1] / -seen.z;
  vClose = smoothstep(4.0, 12.0, pixels);
  // Más chico que esto, la pantalla lo pierde.
  gl_PointSize = max(pixels, 1.8);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uCold;
uniform vec3 uGold;
uniform vec3 uHaze;
varying float vGlow;
varying float vWarm;
varying float vHaze;
varying float vClose;
void main() {
  float fade = clamp(1.0 - length(gl_PointCoord - 0.5) * 2.0, 0.0, 1.0);
  // De lejos es un punto; de cerca, una chispa con su resplandor y no una pelotita.
  float point = smoothstep(0.45, 0.8, fade) * 0.8 + fade * fade * 0.4;
  float spark = smoothstep(0.7, 1.0, fade) * 0.7 + pow(fade, 3.0) * 0.55;
  float grain = mix(point, spark, vClose);
  vec3 color = mix(mix(uCold, uGold, vWarm), uHaze, vHaze);
  gl_FragColor = vec4(color, mix(grain, fade * fade * 0.074, vHaze) * vGlow);
  #include <colorspace_fragment>
}
`;

/** Los colores del polvo: los de siempre, y los de la noche dorada de fin de año. */
const COLORS = {
  usual: { uCold: new Color("#A9C6FF"), uGold: new Color("#FFD890"), uHaze: new Color("#7FA0FF") },
  golden: { uCold: new Color("#FFC971"), uGold: new Color("#FFF0C8"), uHaze: new Color("#C9781C") },
};

export interface Dust {
  points: Points;
  gild(isGolden: boolean): void;
}

/** `ripples` son las ondas que lo encienden al pasar. */
export function createDust(uniforms: WorldUniforms, ripples: Ripples): Dust {
  const pixels = { value: 1 };
  const colors = { uCold: { value: COLORS.usual.uCold }, uGold: { value: COLORS.usual.uGold }, uHaze: { value: COLORS.usual.uHaze } };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...uniforms,
      uRipples: ripples.uniform,
      uPixels: pixels,
      ...colors,
    },
    ...GLOW,
  });
  const dust = new Points(grains(), material);
  dust.frustumCulled = false;
  // Un punto se mide en puntos de la pantalla, y cuántos hay cambia con la nitidez.
  const size = new Vector2();
  dust.onBeforeRender = (renderer: WebGLRenderer) => {
    pixels.value = renderer.getDrawingBufferSize(size).y / 2;
  };
  const gild = (isGolden: boolean): void => {
    const { uCold, uGold, uHaze } = isGolden ? COLORS.golden : COLORS.usual;
    colors.uCold.value = uCold;
    colors.uGold.value = uGold;
    colors.uHaze.value = uHaze;
  };
  return { points: dust, gild };
}

/** A qué altura y a cuánto del centro va un granito, y su tamaño. */
interface Grain {
  height: number;
  radius: number;
  size: number;
}

/** Muchos chiquitos y pocos grandes. */
const speck = (biggest: number): number => 0.05 + (biggest - 0.05) * Math.random() ** 3;

/** El anillo es finito, y tiene dos carriles poblados con un hueco en el medio. */
function inRing(size: number): Grain {
  // Sumando tres azares, casi todos quedan cerca del medio.
  const spread = between(-1, 1) + between(-1, 1) + between(-1, 1);
  const share = Math.random() < 0.55 ? between(0, 0.42) : between(0.52, 1);
  return { height: -0.35 + spread * 0.17, radius: RING.from + share * (RING.to - RING.from), size };
}

const loose = (): Grain => ({ height: between(-11, 1.5), radius: between(4, 26), size: speck(0.26) });

function grains(): BufferGeometry {
  const all = [
    ...Array.from({ length: RING_GRAINS }, () => inRing(speck(0.21))),
    ...Array.from({ length: LOOSE_GRAINS }, loose),
    ...Array.from({ length: HAZE }, () => inRing(between(2, 3.6))),
  ];
  const place = all.flatMap(({ height, radius }) => [between(0, TAU), height, radius]);
  const look = all.flatMap(({ size }) => [size, Math.random(), Math.random() < GOLDEN_SHARE ? 1 : 0]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(place), 3));
  geometry.setAttribute("look", new BufferAttribute(Float32Array.from(look), 3));
  return geometry;
}
