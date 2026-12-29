// Las chispas de los fuegos: cada una es una estela de varios tramos, que se curva al caer y se apaga hacia atrás. Dónde está
// cada tramo lo saca la placa de la edad de la chispa: el procesador no mueve ninguna, y por eso una máquina lenta aguanta
// miles, se puede ir a cualquier segundo, y dos pantallas dibujan lo mismo.
import {
  BufferAttribute,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  type IUniform,
  type WebGLRenderer,
} from "three";
import { GLOW } from "../kit/materials.ts";

/** Una chispa: cuatro números que cada fuego usa a su modo. Los tres primeros suelen ser hacia dónde sale. */
export type Aim = readonly [x: number, y: number, z: number, luck: number];

/**
 * La forma que se repite: un rectángulo por tramo. Las chispas van enteras y en orden: dibujar solo las primeras deja un fuego
 * con menos chispas, y no chispas cortadas (setShare).
 */
export function streakShape(sparks: readonly Aim[], pieces: number): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const each = Array.from({ length: pieces }, (_, piece) => piece);
  geometry.setAttribute("aim", new InstancedBufferAttribute(Float32Array.from(sparks.flatMap((aim) => each.flatMap(() => aim))), 4));
  geometry.setAttribute("piece", new InstancedBufferAttribute(Float32Array.from(sparks.flatMap(() => each)), 1));
  geometry.instanceCount = sparks.length * pieces;
  geometry.userData = { sparks: sparks.length, pieces };
  return geometry;
}

/** Cuántas de sus chispas se dibujan, de 0 a 1. */
export function setShare(geometry: InstancedBufferGeometry, share: number): void {
  const { sparks, pieces } = geometry.userData as { sparks: number; pieces: number };
  geometry.instanceCount = Math.ceil(sparks * share) * pieces;
}

/** Lo que cada fuego dice de sus chispas, en el lenguaje de la placa. Tiene a mano `aim`, `uAge` y lo que declare. */
export interface StreakLook {
  /** `float ageNow()`: cuántos segundos lleva encendida esta chispa. Negativo si todavía no salió. */
  age: string;
  /** `vec3 placeAt(float age)`: dónde está a esa edad. */
  place: string;
  /** `vec4 shineAt(float age, float back)`: su color y su luz. `back` va de 0, en la punta, a 1, en el final de la estela. */
  shine: string;
  /** Cuántos tramos tiene la estela, cuántos segundos dura cada uno y su ancho, en unidades de la isla. */
  pieces: number;
  pieceSeconds: number;
  width: number;
  uniforms: Record<string, IUniform>;
}

const vertexShader = ({ age, place, shine, pieces, pieceSeconds, width }: StreakLook): string => /* glsl */ `
attribute vec4 aim;
attribute float piece;
uniform float uAge;
uniform vec2 uScreen;
varying float vAcross;
varying vec4 vShine;

float luckOf(float seed) { return fract(sin(seed * 78.233 + aim.w * 311.7) * 43758.5453); }
${age}
${place}
${shine}

vec4 seenAt(float age) { return projectionMatrix * modelViewMatrix * vec4(placeAt(max(age, 0.0)), 1.0); }

void main() {
  float now = ageNow();
  float age = now - piece * ${pieceSeconds.toFixed(4)};
  float back = (piece + 1.0 - position.y) / ${pieces.toFixed(1)};
  vShine = shineAt(now, back);
  vAcross = position.x;
  // Afuera de la pantalla: todavía no salió, o ya se apagó.
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (age < 0.0 || vShine.a <= 0.003) return;
  vec4 head = seenAt(age);
  vec4 tail = seenAt(age - ${pieceSeconds.toFixed(4)});
  vec2 along = (head.xy / head.w - tail.xy / tail.w) * uScreen;
  float reach = length(along);
  vec2 forward = reach > 0.01 ? along / reach : vec2(0.0, 1.0);
  // Más fina que esto, la pantalla la pierde: se dibuja del ancho mínimo, y con menos luz.
  float wanted = ${width.toFixed(4)} * length(modelViewMatrix[0].xyz) * (1.0 - 0.55 * back) * projectionMatrix[1][1] * uScreen.y * 0.5 / head.w;
  float pixels = max(wanted, 1.5);
  vShine.a *= min(1.0, 0.35 + 0.65 * wanted / pixels);
  vec4 at = mix(tail, head, position.y);
  vec2 aside = vec2(-forward.y, forward.x) * position.x * pixels + forward * (position.y - 0.5) * pixels * 0.6;
  at.xy += aside * 2.0 / uScreen * at.w;
  gl_Position = at;
}
`;

const FRAGMENT = /* glsl */ `
varying float vAcross;
varying vec4 vShine;
void main() {
  float inside = 1.0 - abs(vAcross);
  // Un hilo bien encendido en el medio, y su resplandor.
  float light = smoothstep(0.45, 0.95, inside) + inside * inside * 0.4;
  gl_FragColor = vec4(mix(vShine.rgb, vec3(1.0, 0.97, 0.88), smoothstep(0.75, 1.0, inside) * 0.35), light * vShine.a);
  #include <colorspace_fragment>
}
`;

/** El tamaño de la pantalla, en puntos: lo comparten todas las chispas. */
const screen = { value: new Vector2(1, 1) };

export type Streaks = Mesh<InstancedBufferGeometry, ShaderMaterial>;

/** Un puñado de chispas. Su edad es `material.uniforms.uAge`. */
export function createStreaks(geometry: InstancedBufferGeometry, look: StreakLook): Streaks {
  const uniforms = { uAge: { value: -1 }, uScreen: screen, ...look.uniforms };
  const mesh = new Mesh(geometry, new ShaderMaterial({ vertexShader: vertexShader(look), fragmentShader: FRAGMENT, uniforms, side: DoubleSide, ...GLOW }));
  // Las mueve la placa: three no sabe dónde están.
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.onBeforeRender = (renderer: WebGLRenderer) => renderer.getDrawingBufferSize(screen.value);
  return mesh;
}
