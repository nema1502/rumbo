// Los focos dorados: con ellos está escrito el año y está prendido el aro. Cada uno sabe a qué hora se prende y a qué hora se
// apaga, y titila apenas. Son puntos que dibuja la placa: mil cuestan lo mismo que uno.
import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector2, type WebGLRenderer } from "three";
import { GLOW } from "../kit/materials.ts";
import type { Point3 } from "../kit/math.ts";

export interface Lamp extends Point3 {
  /** Cuándo se prende y cuándo se apaga, en segundos desde las doce. Y cuándo se vuelve a prender, para quedarse. */
  on: number;
  off: number;
  again: number;
}

const VERTEX = /* glsl */ `
// Se prende, se apaga, se vuelve a prender, y a qué ritmo titila.
attribute vec4 hours;
uniform float uSince;
uniform float uSize;
uniform float uPixels;
uniform float uSpan;
uniform float uShare;
uniform float uSweep;
varying float vLight;
varying float vHot;

void main() {
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  float first = smoothstep(hours.x, hours.x + 0.1, uSince) * (1.0 - smoothstep(hours.y, hours.y + 0.12, uSince));
  float second = smoothstep(hours.z, hours.z + 0.08, uSince);
  // Recién prendido arde más fuerte.
  vHot = second * exp(-max(uSince - hours.z, 0.0) * 2.2);
  float beat = 0.9 + 0.1 * sin(uSince * (2.0 + 2.0 * hours.w) + hours.w * 40.0);
  // Cada tanto pasa un brillo de una punta a la otra, como en una marquesina.
  float sweep = position.x / uSpan - mix(-0.8, 0.8, fract(uSince / 5.5));
  vHot = max(vHot, second * 0.42 * uSweep * exp(-sweep * sweep * 90.0));
  vLight = max(first, second) * beat * uShare;
  float size = uSize * length(modelViewMatrix[0].xyz) * (1.0 + 0.7 * vHot);
  gl_PointSize = vLight <= 0.01 ? 0.0 : max(size * uPixels * projectionMatrix[1][1] / -seen.z, 3.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uGlass;
uniform vec3 uGlow;
varying float vLight;
varying float vHot;
void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0;
  // El foco, casi blanco en el medio y de oro en el borde, y su resplandor.
  float bulb = 1.0 - smoothstep(0.27, 0.36, away);
  float middle = 1.0 - smoothstep(0.0, 0.3, away);
  float glow = pow(max(0.0, 1.0 - away), 1.8);
  vec3 color = mix(uGlow, uGlass, clamp(middle * 1.15 + vHot * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(color, min(1.0, bulb + glow * (0.75 + vHot * 0.5)) * vLight);
  #include <colorspace_fragment>
}
`;

export class Lamps {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly since = { value: -Infinity };
  private readonly share = { value: 1 };
  private readonly sweep = { value: 1 };

  /** `size` es el ancho de un foco con su resplandor, en unidades de la isla. */
  constructor(lamps: readonly Lamp[], size: number) {
    const xs = lamps.map(({ x }) => x);
    const pixels = { value: 1 };
    const uniforms = {
      uSince: this.since,
      uSize: { value: size },
      uPixels: pixels,
      uSpan: { value: Math.max(...xs) - Math.min(...xs) },
      uShare: this.share,
      uSweep: this.sweep,
      uGlass: { value: new Color("#FFF6DC") },
      uGlow: { value: new Color("#FFB02E") },
    };
    this.points = new Points(lampShape(lamps), new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, ...GLOW }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    const screen = new Vector2();
    this.points.onBeforeRender = (renderer: WebGLRenderer) => {
      pixels.value = renderer.getDrawingBufferSize(screen).y / 2;
    };
  }

  /** `share` es cuánta luz les queda, y `sweep`, cuánto se nota el brillo que los recorre. De 0 a 1. */
  step(since: number, share = 1, sweep = 1): void {
    this.since.value = since;
    this.share.value = share;
    this.sweep.value = sweep;
  }
}

function lampShape(lamps: readonly Lamp[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(lamps.flatMap(({ x, y, z }) => [x, y, z])), 3));
  const hours = lamps.flatMap(({ on, off, again }, i) => [on, off, again, (i * 0.61803) % 1]);
  geometry.setAttribute("hours", new BufferAttribute(Float32Array.from(hours), 4));
  return geometry;
}
