// Las estrellas de atrás, en tres capas. Es un mosaico que se repite: al girar la cámara lo que sale por un lado entra por
// el otro, y las capas de adelante se corren un poco más que las del fondo. Las que no se mueven nunca son las del cielo
// de la página (FlatSky), que se ve atrás del lienzo.
import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector2, type WebGLRenderer } from "three";
import { GLOW } from "../../kit/materials.ts";
import { TAU } from "../../kit/math.ts";
import { between } from "../../kit/random.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Viewpoint } from "../../view/framing.ts";

/** Cada capa: cuántas hay, de qué tamaño (en píxeles) y cuánto se corre al dar una vuelta entera. */
const LAYERS = [
  { count: 260, size: [1.2, 2], shift: 0.12 },
  { count: 110, size: [2, 3.2], shift: 0.3 },
  { count: 26, size: [7, 12], shift: 0.55 },
] as const;

const VERTEX = /* glsl */ `
// Su tamaño, cuánto se corre y en qué momento titila.
attribute vec3 look;
uniform vec2 uTurned;
uniform float uTime;
uniform float uSharpness;
varying float vGlow;
varying float vBig;

// El ancho del mosaico, en altos de pantalla: en una angosta se ve un pedazo.
const float WIDTH = 2.6;

void main() {
  vec2 at = fract(position.xy + uTurned * look.y) * 2.0 - 1.0;
  float ratio = projectionMatrix[1][1] / projectionMatrix[0][0];
  // En el fondo de todo.
  gl_Position = vec4(at.x * WIDTH / ratio, at.y, 1.0, 1.0);
  gl_PointSize = look.x * uSharpness;
  vBig = step(5.0, look.x);
  vGlow = 0.72 + 0.28 * sin(uTime * (0.7 + look.z) + look.z * 50.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uShare;
varying float vGlow;
varying float vBig;
void main() {
  vec2 away = abs(gl_PointCoord - 0.5) * 2.0;
  float disc = 1.0 - smoothstep(0.5, 1.0, length(away));
  // Las grandes tienen cuatro puntas.
  float flare = clamp(1.0 - 9.0 * away.x * away.y - max(away.x, away.y), 0.0, 1.0);
  gl_FragColor = vec4(vec3(0.93, 0.96, 1.0), mix(disc * 0.8, flare, vBig) * vGlow * uShare);
  #include <colorspace_fragment>
}
`;

export class Stars {
  readonly points: Points;
  private readonly turned = { value: new Vector2() };
  private readonly time = { value: 0 };
  /** Cuánto se ven, de 0 a 1. */
  readonly share = { value: 1 };

  constructor() {
    const sharpness = { value: 1 };
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTurned: this.turned, uTime: this.time, uSharpness: sharpness, uShare: this.share },
      ...GLOW,
    });
    this.points = new Points(starField(), material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -1;
    this.points.onBeforeRender = (renderer: WebGLRenderer) => {
      sharpness.value = renderer.getPixelRatio();
    };
  }

  step({ time }: Tick, { turn, tilt }: Viewpoint): void {
    this.time.value = time;
    // Al girar hacia un lado, el cielo se corre hacia el otro.
    this.turned.value.set(-turn / TAU, -tilt / TAU);
  }
}

function starField(): BufferGeometry {
  const stars = LAYERS.flatMap(({ count, size: [small, big], shift }) =>
    Array.from({ length: count }, () => ({ size: between(small, big), shift })),
  );
  const place = Float32Array.from(stars.flatMap(() => [Math.random(), Math.random(), 0]));
  const look = Float32Array.from(stars.flatMap(({ size, shift }) => [size, shift, Math.random()]));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(place, 3));
  geometry.setAttribute("look", new BufferAttribute(look, 3));
  return geometry;
}
