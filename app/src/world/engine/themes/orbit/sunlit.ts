// Cómo les da el sol al planeta y a la luna: siempre desde arriba y a la izquierda de la pantalla, como en el dibujo. No
// usan la luz de la isla, que cambia con la hora y gira con la cámara.
import { ShaderMaterial, type IUniform, type Side } from "three";
import { GLOW } from "../../kit/materials.ts";

export const SUNLIT_GLSL = /* glsl */ `
const vec3 SUN = vec3(-0.6, 0.62, 0.5);
const vec3 NIGHT_SIDE = vec3(0.13, 0.11, 0.3);

// El color con su lado de día y su lado de noche.
vec3 sunlit(vec3 color, vec3 facing) {
  float day = smoothstep(-0.25, 0.7, dot(facing, SUN));
  return mix(color * NIGHT_SIDE + NIGHT_SIDE * 0.18, color, day);
}
`;

const VERTEX = /* glsl */ `
varying vec3 vOnBall;
varying vec3 vFacing;
void main() {
  vOnBall = normalize(position);
  vFacing = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * El material de una bola. `paint` es el cuerpo de una función que devuelve su color con transparencia; tiene a mano el
 * punto de la bola (`vOnBall`), hacia dónde mira (`vFacing`) y `sunlit`.
 */
export function ballMaterial(paint: string, uniforms: Record<string, IUniform>, glow?: { side: Side }): ShaderMaterial {
  const declared = Object.keys(uniforms).map((name) => `uniform vec3 ${name};`);
  const fragmentShader = /* glsl */ `
${declared.join("\n")}
varying vec3 vOnBall;
varying vec3 vFacing;
${SUNLIT_GLSL}
vec4 ballColor() {${paint}}
void main() {
  gl_FragColor = ballColor();
  #include <colorspace_fragment>
}
`;
  return new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, ...(glow && { ...GLOW, ...glow }) });
}
