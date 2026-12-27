// Lo que se ve lejísimos: un planeta con su anillo, del color del evento, que asoma por atrás de la brújula, una luna abajo
// a la derecha y las nubes de color. Están en el mismo sitio que en el dibujo (../../../flat/Surroundings.tsx).
import {
  BackSide,
  Color,
  DoubleSide,
  Group,
  Mesh,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  type IUniform,
  type Object3D,
} from "three";
import { GLOW } from "../../kit/materials.ts";
import { lerp, smoothstep } from "../../kit/math.ts";
import type { Viewpoint } from "../../view/framing.ts";
import { createNebulas } from "./nebulas.ts";

/** Dónde van, dicho desde la isla y mirando desde el frente: a la derecha, arriba y hacia quien mira. */
const PLANET = { x: -15.5, y: -10, z: -36, radius: 4.9 };
/** En un celular la pantalla corta a los costados: el planeta se acerca al medio, para que entre. */
const PLANET_NARROW_X = -8;
const NARROW = { from: 1.1, to: 0.5 };
const MOON = { x: 24.5, y: -23.5, z: -5, radius: 2.2 };
/** Al girar la cámara, qué parte del giro se corren. No dan la vuelta: van para un lado y vuelven. */
const DRIFT = 0.13;

/** El sol les da siempre desde arriba y a la izquierda de la pantalla, como en el dibujo. */
const LIT_GLSL = /* glsl */ `
const vec3 LIGHT = vec3(-0.6, 0.62, 0.5);
const vec3 NIGHT = vec3(0.13, 0.11, 0.3);
vec3 lit(vec3 color, vec3 facing) {
  float day = smoothstep(-0.25, 0.7, dot(facing, LIGHT));
  return mix(color * NIGHT + NIGHT * 0.18, color, day);
}
`;

const BALL_VERTEX = /* glsl */ `
varying vec3 vOnBall;
varying vec3 vFacing;
void main() {
  vOnBall = normalize(position);
  vFacing = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLANET_FRAGMENT = /* glsl */ `
${LIT_GLSL}
uniform vec3 uAccent;
varying vec3 vOnBall;
varying vec3 vFacing;
void main() {
  float around = atan(vOnBall.x, vOnBall.z);
  float height = vOnBall.y + 0.03 * sin(around * 3.0 + vOnBall.y * 8.0) + 0.012 * sin(around * 9.0);
  float band = sin(height * 11.0 + 0.6);
  vec3 color = mix(uAccent, vec3(1.0), smoothstep(0.35, 0.5, band) * 0.34);
  color = mix(color, uAccent * 0.55, smoothstep(0.35, 0.5, -band) * 0.7);
  color = mix(color, vec3(1.0), smoothstep(0.93, 0.96, band) * 0.25);
  // El aire, más claro contra el borde.
  float edge = pow(1.0 - clamp(vFacing.z, 0.0, 1.0), 2.4);
  gl_FragColor = vec4(lit(mix(color, vec3(0.8, 0.88, 1.0), edge * 0.6), vFacing), 1.0);
  #include <colorspace_fragment>
}
`;

const MOON_FRAGMENT = /* glsl */ `
${LIT_GLSL}
uniform vec3 uRock;
varying vec3 vOnBall;
varying vec3 vFacing;
// Hacia dónde está cada cráter, y su tamaño.
const vec4 CRATERS[6] = vec4[6](
  vec4(-0.45, 0.35, 0.82, 0.34), vec4(0.3, 0.1, 0.95, 0.24), vec4(-0.1, -0.45, 0.89, 0.28),
  vec4(0.55, 0.6, 0.58, 0.2), vec4(-0.75, -0.15, 0.64, 0.2), vec4(0.5, -0.5, 0.7, 0.16)
);
void main() {
  vec3 color = uRock;
  for (int i = 0; i < 6; i++) {
    float away = distance(vOnBall, normalize(CRATERS[i].xyz)) / CRATERS[i].w;
    color *= 1.0 - 0.24 * (1.0 - smoothstep(0.7, 0.85, away));
    color *= 1.0 + 0.22 * smoothstep(0.78, 0.9, away) * (1.0 - smoothstep(0.98, 1.12, away));
  }
  gl_FragColor = vec4(lit(color, vFacing), 1.0);
  #include <colorspace_fragment>
}
`;

/** El resplandor de alrededor: una cáscara apenas más grande, vista por adentro, que se apaga hacia afuera. */
const HALO_FRAGMENT = /* glsl */ `
uniform vec3 uAccent;
varying vec3 vOnBall;
varying vec3 vFacing;
void main() {
  float near = smoothstep(0.0, 0.62, -vFacing.z);
  float lightSide = 0.35 + 0.65 * smoothstep(-0.6, 0.8, dot(vFacing, vec3(-0.7, 0.7, 0.0)));
  gl_FragColor = vec4(mix(uAccent, vec3(0.75, 0.85, 1.0), 0.45), near * near * 0.5 * lightSide);
  #include <colorspace_fragment>
}
`;

const RINGS_VERTEX = /* glsl */ `
varying float vAway;
varying vec3 vFromCenter;
void main() {
  vAway = length(position.xz);
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  // En tamaños del planeta, para saber qué parte del anillo queda en su sombra.
  vFromCenter = (seen.xyz - (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz) / length(modelViewMatrix[0].xyz);
  gl_Position = projectionMatrix * seen;
}
`;

const RINGS_FRAGMENT = /* glsl */ `
uniform vec3 uAccent;
varying float vAway;
varying vec3 vFromCenter;
void main() {
  float edges = smoothstep(1.32, 1.36, vAway) * (1.0 - smoothstep(1.98, 2.04, vAway));
  float gap = 1.0 - smoothstep(1.68, 1.7, vAway) * (1.0 - smoothstep(1.75, 1.77, vAway)) * 0.85;
  float lanes = 0.72 + 0.28 * sin(vAway * 46.0) * sin(vAway * 17.0);
  vec3 light = normalize(vec3(-0.6, 0.62, 0.5));
  float toLight = dot(vFromCenter, light);
  float inShade = step(toLight, 0.0) * (1.0 - smoothstep(0.94, 1.02, length(vFromCenter - light * toLight)));
  vec3 color = mix(vec3(0.95, 0.9, 0.82), uAccent, 0.15) * (1.0 - inShade * 0.8);
  gl_FragColor = vec4(color, edges * gap * lanes * 0.9);
  #include <colorspace_fragment>
}
`;

export class Planets {
  readonly object = new Group();
  private readonly planet: Object3D;

  constructor(accent: IUniform<Color>) {
    this.planet = createPlanet({ uAccent: accent });
    this.planet.position.set(PLANET.x, PLANET.y, PLANET.z);
    this.planet.scale.setScalar(PLANET.radius);
    const rock = { uRock: { value: new Color("#A79CC6") } };
    const moon = new Mesh(new SphereGeometry(MOON.radius, 32, 24), ballMaterial(MOON_FRAGMENT, rock));
    moon.position.set(MOON.x, MOON.y, MOON.z);
    this.object.add(createNebulas(), this.planet, moon);
  }

  step({ turn, aspect }: Viewpoint): void {
    this.object.rotation.y = turn - DRIFT * Math.sin(turn);
    this.planet.position.x = lerp(PLANET_NARROW_X, PLANET.x, smoothstep(NARROW.to, NARROW.from, aspect));
  }
}

const ballMaterial = (fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial =>
  new ShaderMaterial({ vertexShader: BALL_VERTEX, fragmentShader, uniforms });

/** El planeta mide 1 de radio, y se lo agranda todo junto. */
function createPlanet(uniforms: Record<string, IUniform>): Object3D {
  const planet = new Group();
  const ball = new Mesh(new SphereGeometry(1, 48, 32), ballMaterial(PLANET_FRAGMENT, uniforms));
  const glow = new ShaderMaterial({ vertexShader: BALL_VERTEX, fragmentShader: HALO_FRAGMENT, uniforms, side: BackSide, ...GLOW });
  const halo = new Mesh(new SphereGeometry(1.24, 40, 28), glow);
  const dusty = new ShaderMaterial({
    vertexShader: RINGS_VERTEX,
    fragmentShader: RINGS_FRAGMENT,
    uniforms,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const rings = new Mesh(new RingGeometry(1.3, 2.06, 96, 1).rotateX(-Math.PI / 2), dusty);
  planet.add(ball, halo, rings);
  // Se lo mira desde arriba: sin recostarlo hacia atrás, el anillo se vería casi redondo.
  planet.rotation.set(-0.28, 0, 0.36, "ZXY");
  return planet;
}
