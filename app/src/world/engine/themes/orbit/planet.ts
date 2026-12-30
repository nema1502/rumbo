// El planeta del color del evento: sus franjas, el resplandor de su aire y un anillo que recibe su sombra.
import { BackSide, DoubleSide, Group, Mesh, RingGeometry, ShaderMaterial, SphereGeometry, type IUniform } from "three";
import type { Materials } from "../../kit/materials.ts";
import { ballMaterial, SUNLIT_GLSL } from "./sunlit.ts";

/** El planeta mide 1 de radio: lo demás se dice en esa medida, y se lo agranda todo junto. */
const HALO_RADIUS = 1.24;
const RINGS = { inner: 1.32, outer: 2.04, gap: 1.72 };

const BANDS_GLSL = /* glsl */ `
  float around = atan(vOnBall.x, vOnBall.z);
  float height = vOnBall.y + 0.03 * sin(around * 3.0 + vOnBall.y * 8.0) + 0.012 * sin(around * 9.0);
  float band = sin(height * 11.0 + 0.6);
  vec3 color = mix(uAccent, vec3(1.0), smoothstep(0.35, 0.5, band) * 0.34);
  color = mix(color, uAccent * 0.55, smoothstep(0.35, 0.5, -band) * 0.7);
  color = mix(color, vec3(1.0), smoothstep(0.93, 0.96, band) * 0.25);
  // El aire, más claro contra el borde.
  float edge = pow(1.0 - clamp(vFacing.z, 0.0, 1.0), 2.4);
  return vec4(sunlit(mix(color, vec3(0.8, 0.88, 1.0), edge * 0.6), vFacing), 1.0);
`;

/** Una cáscara apenas más grande, vista por adentro: brilla contra el planeta y se apaga hacia afuera. */
const HALO_GLSL = /* glsl */ `
  float near = smoothstep(0.0, 0.62, -vFacing.z);
  float sunSide = 0.35 + 0.65 * smoothstep(-0.6, 0.8, dot(vFacing, SUN));
  return vec4(mix(uAccent, vec3(0.75, 0.85, 1.0), 0.45), near * near * 0.5 * sunSide);
`;

const RINGS_VERTEX = /* glsl */ `
varying float vAway;
varying vec3 vFromCenter;
void main() {
  vAway = length(position.xz);
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vFromCenter = (seen.xyz - center.xyz) / length(modelViewMatrix[0].xyz);
  gl_Position = projectionMatrix * seen;
}
`;

const RINGS_FRAGMENT = /* glsl */ `
uniform vec3 uAccent;
varying float vAway;
varying vec3 vFromCenter;
${SUNLIT_GLSL}
// 1 entre los dos bordes y 0 afuera, con un paso corto en el medio.
float inside(float from, float to, float value) {
  return smoothstep(from, from + 0.04, value) * (1.0 - smoothstep(to - 0.04, to, value));
}

void main() {
  float body = inside(${RINGS.inner}, ${RINGS.outer}, vAway) * (1.0 - 0.85 * inside(${RINGS.gap - 0.05}, ${RINGS.gap + 0.05}, vAway));
  float lanes = 0.72 + 0.28 * sin(vAway * 46.0) * sin(vAway * 17.0);
  // Lo que queda atrás del planeta, mirado desde el sol, está en sombra.
  vec3 sun = normalize(SUN);
  float toSun = dot(vFromCenter, sun);
  float shade = step(toSun, 0.0) * (1.0 - smoothstep(0.94, 1.02, length(vFromCenter - sun * toSun)));
  vec3 color = mix(vec3(0.95, 0.9, 0.82), uAccent, 0.15) * (1.0 - shade * 0.8) * mix(vec3(1.0), vec3(0.8, 0.44, 0.13), uGolden);
  gl_FragColor = vec4(color, body * lanes * 0.9);
  #include <colorspace_fragment>
}
`;

function rings(uniforms: Record<string, IUniform>): Mesh {
  const look = { side: DoubleSide, transparent: true, depthWrite: false };
  const material = new ShaderMaterial({ vertexShader: RINGS_VERTEX, fragmentShader: RINGS_FRAGMENT, uniforms, ...look });
  return new Mesh(new RingGeometry(RINGS.inner, RINGS.outer, 96, 1).rotateX(-Math.PI / 2), material);
}

export function createPlanet({ accent, golden }: Pick<Materials, "accent" | "golden">): Group {
  const colors = { uAccent: accent };
  const planet = new Group();
  planet.add(
    new Mesh(new SphereGeometry(1, 48, 32), ballMaterial(BANDS_GLSL, colors, golden)),
    new Mesh(new SphereGeometry(HALO_RADIUS, 40, 28), ballMaterial(HALO_GLSL, colors, golden, { side: BackSide })),
    rings({ ...colors, uGolden: golden }),
  );
  // Se lo mira desde arriba: sin recostarlo hacia atrás, el anillo se vería casi redondo.
  planet.rotation.set(-0.28, 0, 0.36, "ZXY");
  return planet;
}
