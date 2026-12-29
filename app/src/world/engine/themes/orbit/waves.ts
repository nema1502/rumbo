// Los aros de luz que se abren en el vacío cuando algo cae o el satélite manda su señal. Van en una lámina a la altura del
// polvo, que se dibuja solo mientras hay alguno.
import { CircleGeometry, Color, Mesh, ShaderMaterial } from "three";
import { GLOW } from "../../kit/materials.ts";
import { SEA_RADIUS } from "../../layout.ts";
import { RIPPLES_GLSL, type Ripples } from "../ripples.ts";

const HEIGHT = -0.3;
/** Su luz de siempre, y la de la noche dorada de fin de año. */
const LIGHT = { usual: new Color("#A9DCFF"), golden: new Color("#FFCB66") };

const VERTEX = /* glsl */ `
varying vec2 vPlace;
void main() {
  vPlace = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${RIPPLES_GLSL}
uniform vec3 uLight;
varying vec2 vPlace;
void main() {
  float light = 0.0;
  for (int i = 0; i < RIPPLES; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.z < 0.0) continue;
    // A cuánto está del borde de la onda: negativo, todavía adentro.
    float away = length(vPlace - ripple.xy) - ripple.z * ripple.w;
    float edge = 1.0 - smoothstep(0.0, 0.16, abs(away));
    float wake = smoothstep(-1.6, 0.0, away) * step(away, 0.0) * 0.3;
    light += (edge * 0.75 + wake) * pow(1.0 - ripple.z, 1.4);
  }
  gl_FragColor = vec4(uLight, min(light, 1.0));
  #include <colorspace_fragment>
}
`;

export class Waves {
  readonly mesh: Mesh;
  private readonly ripples: Ripples;
  private readonly light = { value: LIGHT.usual };

  constructor(ripples: Ripples) {
    this.ripples = ripples;
    const uniforms = { uRipples: ripples.uniform, uLight: this.light };
    const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, ...GLOW });
    this.mesh = new Mesh(new CircleGeometry(SEA_RADIUS, 64).rotateX(-Math.PI / 2), material);
    this.mesh.position.y = HEIGHT;
    this.mesh.visible = false;
  }

  step(): void {
    this.mesh.visible = this.ripples.active;
  }

  gild(isGolden: boolean): void {
    this.light.value = isGolden ? LIGHT.golden : LIGHT.usual;
  }
}
