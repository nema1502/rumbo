// La bruma tibia que queda entre quienes están adelante y quienes están atrás. Se enciende con la luz que viene de atrás, y separa a
// los unos de los otros: sin ella, una silueta negra sobre otra silueta negra no se ve.
import { Color, Group, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { GLOW } from "../kit/materials.ts";
import { GRAIN_GLSL } from "../kit/shader.ts";

/** Dónde flota cada capa, qué tan grande es y cuánta luz junta. La primera pasa por el medio de la plaza. */
const LAYERS = [
  { z: -0.6, y: 1.5, width: 19, height: 5.2, light: 0.5 },
  { z: -4.6, y: 2.2, width: 30, height: 9, light: 0.62 },
  { z: -12, y: 3.4, width: 58, height: 17, light: 0.75 },
];

const VERTEX = /* glsl */ `
varying vec2 vPlace;
void main() {
  vPlace = position.xy * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uLight;
varying vec2 vPlace;
${GRAIN_GLSL}
void main() {
  float near = 1.0 - min(length(vPlace), 1.0);
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb = (gl_FragColor.rgb * near * near * uLight + grain() / 255.0) * step(0.001, near);
}
`;

export class Haze {
  readonly object = new Group();
  private readonly color = { value: new Color() };
  private readonly lights: { value: number }[];

  constructor() {
    this.lights = LAYERS.map(({ z, y, width, height }) => {
      const uLight = { value: 0 };
      const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uColor: this.color, uLight }, ...GLOW });
      const cloud = new Mesh(new PlaneGeometry(1, 1), material);
      cloud.position.set(0, y, z);
      cloud.scale.set(width, height, 1);
      cloud.renderOrder = 3;
      this.object.add(cloud);
      return uLight;
    });
  }

  /** `amount` es cuánta luz la atraviesa, de 0 a 1, y `color`, el de lo que arde atrás. */
  step(amount: number, color: Color): void {
    this.object.visible = amount > 0.004;
    this.color.value.copy(color);
    this.lights.forEach((light, i) => (light.value = amount * LAYERS[i]!.light));
  }
}
