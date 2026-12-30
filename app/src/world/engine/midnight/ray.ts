// La aguja mirada desde el cielo: un rayo de luz que sale de su punta y llega al aro, con la estela de lo que acaba de barrer. Cuando se
// clava en el norte arde, y desde el medio de la plaza se abre una onda de oro.
import { CircleGeometry, Color, Mesh, ShaderMaterial } from "three";
import { NEEDLE_LOCKS, needleTurns } from "../../midnight-show.ts";
import { GLOW } from "../kit/materials.ts";
import { TAU } from "../kit/math.ts";
import { GROUND_HEIGHT, RIM_RADIUS } from "../layout.ts";

/** Hasta dónde llega el rayo, y a qué altura flota: arriba del piso y abajo de las cabezas. */
const REACH = RIM_RADIUS + 0.9;
const HEIGHT = GROUND_HEIGHT + 0.5;
/** Cuánto dura lo que deja barrido, en segundos, y lo mínimo que mide, en radianes. */
const TRAIL = { seconds: 0.42, least: 0.015 };
/** Cuánto tarda en apagarse cuando se clava, y la onda en llegar al aro. */
const LOCK = { fades: 0.75, spreads: 0.42 };

const VERTEX = /* glsl */ `
varying vec2 vPlace;
void main() {
  vPlace = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uGold;
uniform float uTurn;
uniform float uTrail;
uniform float uLock;
uniform float uWave;
varying vec2 vPlace;
void main() {
  float away = length(vPlace);
  vec2 tip = -vec2(sin(uTurn), cos(uTurn));
  float ahead = dot(vPlace, tip);
  float aside = abs(dot(vPlace, vec2(tip.y, -tip.x)));
  // El rayo: un hilo casi blanco con su resplandor, más ancho cuanto más lejos. La cola de la aguja es corta y tenue.
  float wide = (0.05 + 0.012 * away) * (1.0 + 2.2 * uLock);
  float across = aside / wide;
  float ray = exp(-across * across) + 0.32 * exp(-across / 3.2);
  ray *= ahead > 0.0 ? smoothstep(0.5, 1.4, away) * mix(1.0, 0.5, away / ${REACH.toFixed(2)}) : 0.3 * (1.0 - smoothstep(2.6, 3.9, away)) * smoothstep(0.5, 1.4, away);
  // Lo barrido queda del lado de donde viene.
  float behind = mod(atan(-vPlace.x, -vPlace.y) - uTurn, ${TAU.toFixed(5)});
  float swept = exp(-behind / uTrail) * 0.34 * smoothstep(0.6, 3.0, away) * (1.0 - 0.55 * away / ${REACH.toFixed(2)});
  float crest = (away - uWave) / 0.5;
  float wave = exp(-crest * crest) * uLock * step(0.01, uWave) * 0.75;
  float edge = 1.0 - smoothstep(${(REACH - 0.6).toFixed(2)}, ${REACH.toFixed(2)}, away);
  float light = (ray * (0.85 + 0.9 * uLock) + swept + wave) * edge;
  gl_FragColor = vec4(mix(uGold, uHot, clamp(ray * 0.9 + uLock * 0.3, 0.0, 1.0)), min(light, 1.0));
  #include <colorspace_fragment>
}
`;

export class Ray {
  readonly mesh: Mesh<CircleGeometry, ShaderMaterial>;
  private readonly turn = { value: 0 };
  private readonly trail = { value: 1 };
  private readonly lock = { value: 0 };
  private readonly wave = { value: 0 };

  constructor() {
    const uniforms = {
      uHot: { value: new Color("#FFF1CC") }, uGold: { value: new Color("#FFB338") }, uTurn: this.turn, uTrail: this.trail, uLock: this.lock, uWave: this.wave,
    };
    // Es luz en el aire: no la tapan ni la gente ni los postes.
    const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, ...GLOW, depthTest: false });
    this.mesh = new Mesh(new CircleGeometry(REACH, 72).rotateX(-Math.PI / 2), material);
    this.mesh.position.y = HEIGHT;
    this.mesh.renderOrder = 2;
  }

  /** Solo se la ve desde el cielo: mirada desde la plaza sería una raya en el piso. */
  step(since: number, isAbove: boolean): void {
    this.mesh.visible = isAbove;
    if (!isAbove) return;
    const speed = Math.abs(needleTurns(since) - needleTurns(since - 0.02)) / 0.02;
    const locked = since - NEEDLE_LOCKS;
    this.turn.value = needleTurns(since) * TAU;
    this.trail.value = Math.max(TRAIL.least, speed * TAU * TRAIL.seconds);
    this.lock.value = locked < 0 ? 0 : Math.exp(-locked / LOCK.fades);
    this.wave.value = locked < 0 ? 0 : REACH * (1 - Math.exp(-locked / LOCK.spreads));
  }
}
