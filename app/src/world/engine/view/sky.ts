// El resplandor del amanecer y del atardecer. El cielo de la página (FlatSky) está siempre atrás del lienzo, con el color
// del evento y sus nubes, y tiene dos luces: día y noche. Lo que hay entre las dos lo pinta esto encima, y de paso tapa el
// momento en que una cambia por la otra.
import { Color, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import type { ThemeLight } from "../themes/theme.ts";
import { colorAt, numberAt } from "./daylight.ts";

const VERTEX = /* glsl */ `
varying vec2 vScreen;
void main() {
  vScreen = position.xy;
  // Pegado al fondo: queda atrás de todo lo demás.
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vScreen;
uniform vec3 uCenter;
uniform vec3 uEdge;
uniform float uAmount;
void main() {
  // Un óvalo apenas más arriba del medio, donde está la isla.
  float away = length((vScreen - vec2(0.0, 0.08)) / vec2(1.5, 1.2));
  gl_FragColor = vec4(mix(uCenter, uEdge, clamp((away - 0.4) / 0.6, 0.0, 1.0)), uAmount);
  #include <colorspace_fragment>
}
`;

export class Sky {
  readonly mesh: Mesh;
  private readonly center = { value: new Color() };
  private readonly edge = { value: new Color() };
  private readonly amount = { value: 0 };
  private readonly look: ThemeLight;

  constructor(look: ThemeLight) {
    this.look = look;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uCenter: this.center, uEdge: this.edge, uAmount: this.amount },
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  light(moment: number): void {
    colorAt(this.look.skyCenter, moment, this.center.value);
    colorAt(this.look.skyEdge, moment, this.edge.value);
    this.amount.value = numberAt(this.look.skyGlow, moment);
    this.mesh.visible = this.amount.value > 0;
  }
}
