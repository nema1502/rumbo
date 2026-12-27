// El polvo que brilla donde en la otra isla hay mar. La mayoría gira en un anillo alrededor del asteroide, más rápido
// adentro que afuera, como los de verdad; el resto está suelto, más abajo. Cada granito tiene su altura: al girar la
// cámara unos se corren más que otros, y se ve que abajo no hay nada.
import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector2, type WebGLRenderer } from "three";
import { FIELD_GLSL, type WorldUniforms } from "../../ground/glsl.ts";
import { GLOW } from "../../kit/materials.ts";
import { TAU, type Point } from "../../kit/math.ts";
import { between } from "../../kit/random.ts";
import { Ripples, RIPPLES_GLSL } from "../ripples.ts";

const RING_GRAINS = 1900;
const LOOSE_GRAINS = 420;
/** Manchones grandes y casi transparentes: de lejos, el anillo es una cinta de bruma. */
const HAZE = 340;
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
  at.y += wave * 0.7;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * seen;
  float twinkle = 0.6 + 0.4 * sin(uTime * (1.0 + look.y) + look.y * 40.0);
  // Sobre la tierra no se posa.
  float outside = 1.0 - smoothstep(-0.9, -0.4, fieldAt(at.xz).r) * step(-1.2, at.y);
  vGlow = (twinkle + wave * 1.6) * outside;
  vWarm = look.z;
  vHaze = step(1.0, look.x);
  gl_PointSize = look.x * (1.0 + wave) * uPixels * projectionMatrix[1][1] / -seen.z;
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uCold;
uniform vec3 uGold;
uniform vec3 uHaze;
varying float vGlow;
varying float vWarm;
varying float vHaze;
void main() {
  float fade = clamp(1.0 - length(gl_PointCoord - 0.5) * 2.0, 0.0, 1.0);
  float grain = smoothstep(0.45, 0.8, fade) * 0.8 + fade * fade * 0.4;
  vec3 color = mix(mix(uCold, uGold, vWarm), uHaze, vHaze);
  gl_FragColor = vec4(color, mix(grain, fade * fade * 0.062, vHaze) * vGlow);
  #include <colorspace_fragment>
}
`;

export class Dust {
  readonly points: Points;
  private readonly ripples = new Ripples();

  constructor(uniforms: WorldUniforms) {
    const pixels = { value: 1 };
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...uniforms,
        uRipples: this.ripples.uniform,
        uPixels: pixels,
        uCold: { value: new Color("#A9C6FF") },
        uGold: { value: new Color("#FFD890") },
        uHaze: { value: new Color("#7FA0FF") },
      },
      ...GLOW,
    });
    this.points = new Points(grains(), material);
    this.points.frustumCulled = false;
    // Un punto se mide en puntos de la pantalla, y cuántos hay cambia con la nitidez.
    const size = new Vector2();
    this.points.onBeforeRender = (renderer: WebGLRenderer) => {
      pixels.value = renderer.getDrawingBufferSize(size).y / 2;
    };
  }

  wave(at: Point, reach: number): void {
    this.ripples.open(at, reach);
  }

  step(dt: number): void {
    this.ripples.step(dt);
  }
}

/** El anillo tiene dos carriles más poblados y un hueco en el medio. */
function ringRadius(): number {
  const share = Math.random() < 0.55 ? between(0, 0.42) : between(0.52, 1);
  return RING.from + share * (RING.to - RING.from);
}

function grains(): BufferGeometry {
  const total = RING_GRAINS + LOOSE_GRAINS + HAZE;
  const place = new Float32Array(total * 3);
  const look = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    const isHaze = i >= RING_GRAINS + LOOSE_GRAINS;
    const inRing = i < RING_GRAINS || isHaze;
    // Sumando tres azares, casi todos quedan cerca del medio.
    const spread = between(-1, 1) + between(-1, 1) + between(-1, 1);
    const height = inRing ? -0.35 + spread * 0.17 : between(-11, 1.5);
    const radius = inRing ? ringRadius() : between(4, 26);
    place.set([between(0, TAU), height, radius], i * 3);
    // Muchos chiquitos y pocos grandes.
    const size = isHaze ? between(2, 3.6) : 0.05 + (inRing ? 0.12 : 0.18) * Math.random() ** 3;
    look.set([size, Math.random(), Math.random() < 0.24 ? 1 : 0], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(place, 3));
  geometry.setAttribute("look", new BufferAttribute(look, 3));
  return geometry;
}
