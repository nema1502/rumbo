// El cielo: un color en el medio y otro hacia los bordes. Es un rectángulo pegado al fondo de la pantalla, y se dibuja al
// final de lo macizo: así la placa pinta solo lo que quedó vacío.
import { Color, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { colorAt } from "./daylight.ts";
import type { ThemeLight } from "../themes/theme.ts";

const VERTEX = /* glsl */ `
varying vec2 vScreen;
void main() {
  vScreen = position.xy;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vScreen;
uniform vec3 uCenter;
uniform vec3 uEdge;
void main() {
  // Un óvalo apenas más arriba del medio, donde está la isla.
  float away = length((vScreen - vec2(0.0, 0.08)) / vec2(1.5, 1.2));
  gl_FragColor = vec4(mix(uCenter, uEdge, clamp((away - 0.4) / 0.6, 0.0, 1.0)), 1.0);
  #include <colorspace_fragment>
}
`;

export class Sky {
  readonly mesh: Mesh;
  private readonly center = { value: new Color() };
  private readonly edge = { value: new Color() };
  private readonly look: ThemeLight;

  constructor(look: ThemeLight) {
    this.look = look;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uCenter: this.center, uEdge: this.edge },
      depthWrite: false,
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  light(moment: number): void {
    colorAt(this.look.skyCenter, moment, this.center.value);
    colorAt(this.look.skyEdge, moment, this.edge.value);
  }
}
