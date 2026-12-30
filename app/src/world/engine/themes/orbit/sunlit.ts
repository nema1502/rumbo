// Cómo les da el sol al planeta y a la luna: siempre desde arriba y a la izquierda de la pantalla, como en el dibujo. No
// usan la luz de la isla, que cambia con la hora y gira con la cámara.
import { ShaderMaterial, type IUniform, type Side } from "three";
import { GLOW } from "../../kit/materials.ts";

export const SUNLIT_GLSL = /* glsl */ `
uniform float uGolden;
const vec3 SUN = vec3(-0.6, 0.62, 0.5);

// El color con su lado de día y su lado de noche, que es violeta. En la noche dorada de fin de año es todo de negro y oro.
vec3 sunlit(vec3 color, vec3 facing) {
  color = mix(color, vec3(1.0, 0.55, 0.15) * dot(color, vec3(0.3, 0.55, 0.15)), uGolden * 0.85);
  vec3 dark = mix(vec3(0.13, 0.11, 0.3), vec3(0.1, 0.06, 0.03), uGolden);
  float day = smoothstep(-0.25, 0.7, dot(facing, SUN));
  return mix(color * dark + dark * 0.18, color, day);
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
 * punto de la bola (`vOnBall`), hacia dónde mira (`vFacing`) y `sunlit`. `colors` son los suyos, y `golden`, el de los materiales.
 */
export function ballMaterial(paint: string, colors: Record<string, IUniform>, golden: IUniform<number>, glow?: { side: Side }): ShaderMaterial {
  const declared = Object.keys(colors).map((name) => `uniform vec3 ${name};`);
  const uniforms = { ...colors, uGolden: golden };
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
