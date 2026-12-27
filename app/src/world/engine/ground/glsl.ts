// Lo que comparten los dibujos del piso y de lo que rodea la isla: leer la grilla (field.ts) y un ruido suave.
import type { DataTexture, IUniform } from "three";
import { FIELD_SIZE } from "./field.ts";
import { glslNumber } from "./relief.ts";

/** Los datos que la placa recibe en cada cuadro. Los comparten todos los materiales que los usan. */
export interface WorldUniforms {
  uField: IUniform<DataTexture>;
  uTime: IUniform<number>;
  /** Cuánto se prenden las luces: 0 de día, 1 de noche. */
  uNight: IUniform<number>;
}

export const colorDeclarations = (names: readonly string[]): string => names.map((name) => `uniform vec3 ${name};`).join("\n");

export const FIELD_GLSL = /* glsl */ `
uniform sampler2D uField;
uniform float uTime;
uniform float uNight;

// Rojo: a cuánto está la orilla. Verde: el sendero. Azul: la luz de los faroles.
vec4 fieldAt(vec2 place) { return texture2D(uField, place / ${glslNumber(FIELD_SIZE)} + 0.5); }

float grain(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 k = fract(p);
  k = k * k * (3.0 - 2.0 * k);
  float top = mix(grain(cell), grain(cell + vec2(1.0, 0.0)), k.x);
  float bottom = mix(grain(cell + vec2(0.0, 1.0)), grain(cell + vec2(1.0, 1.0)), k.x);
  return mix(top, bottom, k.y);
}
`;
