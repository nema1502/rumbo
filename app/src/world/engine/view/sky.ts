// El resplandor del amanecer y del atardecer. El cielo de la página (FlatSky) está siempre atrás del lienzo, con el color
// del evento y sus nubes, y tiene dos luces: día y noche. Lo que hay entre las dos lo pinta esto encima, y de paso tapa el
// momento en que una cambia por la otra.
import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { GRAIN_GLSL } from "../kit/shader.ts";
import type { ThemeLight } from "../themes/theme.ts";
import { colorAt, numberAt } from "./daylight.ts";
import type { Festive } from "./lighting.ts";

const VERTEX = /* glsl */ `
varying vec2 vScreen;
varying vec2 vHeart;
varying float vWide;
uniform vec3 uFire;
uniform float uFollow;
void main() {
  vScreen = position.xy;
  // El resplandor de siempre va apenas más arriba del medio, donde está la isla. El de un fuego, atrás del fuego.
  vec4 fire = projectionMatrix * viewMatrix * vec4(uFire, 1.0);
  vHeart = mix(vec2(0.0, 0.08), fire.xy / max(fire.w, 0.01), uFollow);
  vWide = projectionMatrix[1][1] / projectionMatrix[0][0];
  // Pegado al fondo: queda atrás de todo lo demás.
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

/** La noche dorada: negra, con un resplandor tibio que sigue a cada fuego y se apaga con él. */
const GOLDEN = { center: new Color("#070301"), lit: new Color("#643C12"), edge: new Color("#000000") };

const FRAGMENT = /* glsl */ `
varying vec2 vScreen;
varying vec2 vHeart;
varying float vWide;
uniform float uFollow;
uniform vec3 uCenter;
uniform vec3 uEdge;
uniform float uAmount;
${GRAIN_GLSL}
void main() {
  float away = length((vScreen - vHeart) / vec2(1.5, 1.2));
  float usual = clamp((away - 0.4) / 0.6, 0.0, 1.0);
  // El de un fuego es redondo, y se va de a poco.
  float round = 1.0 - clamp(length((vScreen - vHeart) * vec2(vWide, 1.0)) / 1.8, 0.0, 1.0);
  gl_FragColor = vec4(mix(uCenter, uEdge, mix(usual, 1.0 - round * round * round, uFollow)), uAmount);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (grain() - 0.5) / 255.0 * uFollow;
}
`;

const warm = new Color();
/** Cualquier otra hora de cualquier otro día. */
const USUAL = { gold: 0, glow: 0, black: 0, from: { x: 0, y: 0, z: 0 }, aimed: 0 };

export class Sky {
  readonly mesh: Mesh;
  private readonly center = { value: new Color() };
  private readonly edge = { value: new Color() };
  private readonly amount = { value: 0 };
  private readonly fire = { value: new Vector3() };
  private readonly follow = { value: 0 };
  private readonly look: ThemeLight;

  constructor(look: ThemeLight) {
    this.look = look;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uCenter: this.center, uEdge: this.edge, uAmount: this.amount, uFire: this.fire, uFollow: this.follow },
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  /** `mood` es la medianoche de fin de año. Mientras se cuenta se corre, y queda el negro de la página: ahí atrás van los números. */
  light(moment: number, mood: Festive | null = null): void {
    const { gold, glow, black, from, aimed } = mood ?? USUAL;
    warm.copy(GOLDEN.center).lerp(GOLDEN.lit, glow);
    colorAt(this.look.skyCenter, moment, this.center.value).lerp(warm, gold);
    colorAt(this.look.skyEdge, moment, this.edge.value).lerp(GOLDEN.edge, gold);
    this.amount.value = Math.max(gold, numberAt(this.look.skyGlow, moment) * (1 - black));
    this.fire.value.set(from.x, from.y, from.z);
    this.follow.value = gold * aimed;
    this.mesh.visible = this.amount.value > 0;
  }
}
