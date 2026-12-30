// El piso mojado de la noche de fin de año: negro, y con la luz de atrás estirada hacia quien mira. En cualquier otra noche está seco, y el
// suelo se dibuja como siempre.
import { Color, Vector3, type IUniform } from "three";
import type { Point3 } from "../kit/math.ts";
import type { ShaderAdditions } from "../kit/shader.ts";
import { GROUND_HEIGHT } from "../layout.ts";

export class Wet {
  readonly uniforms: { uWet: IUniform<number>; uShine: IUniform<Color>; uShineFrom: IUniform<Vector3>; uShineWide: IUniform<number> } = {
    uWet: { value: 0 },
    uShine: { value: new Color(0) },
    uShineFrom: { value: new Vector3(0, 1, 0) },
    uShineWide: { value: 0.2 },
  };

  /** Cuánto está mojado, de 0 a 1, y el reflejo: de dónde viene la luz, su color, cuánta es y qué tan ancha se la ve. */
  set(amount: number, from: Point3, color: Color, light: number, wide: number): void {
    const { uWet, uShine, uShineFrom, uShineWide } = this.uniforms;
    uWet.value = amount;
    uShine.value.copy(color).multiplyScalar(light);
    uShineFrom.value.set(from.x, from.y, from.z);
    uShineWide.value = wide;
  }
}

/**
 * Va en el material del suelo, que sabe a cuánto está del centro (`radius`), del sendero (`here.g`) y de la orilla (`shore`). El reflejo es una
 * columna: el piso no está parejo, y a ras del suelo todo lo que brilla atrás se estira para abajo. Donde alguien hace sombra, no llega.
 */
export const WET_GLSL: ShaderAdditions = {
  common: "uniform float uWet;\nuniform vec3 uShine;\nuniform vec3 uShineFrom;\nuniform float uShineWide;",
  roughnessmap_fragment: /* glsl */ `
float damp = 0.0;
if (uWet > 0.0) {
  float paved = max(1.0 - smoothstep(4.72, 4.78, radius), smoothstep(-0.02, 0.05, here.g) * smoothstep(0.1, 0.3, shore));
  damp = uWet * mix(0.35, 1.0, paved);
  roughnessFactor = mix(roughnessFactor, 0.34, damp);
  diffuseColor.rgb *= mix(1.0, 0.3, uWet * mix(0.75, 1.0, paved));
}
`,
  lights_fragment_end: /* glsl */ `
#if NUM_DIR_LIGHTS > 0
if (damp > 0.0) {
  vec3 way = normalize(vec3(vPlace.x, ${GROUND_HEIGHT.toFixed(2)}, vPlace.y) - cameraPosition);
  vec2 uneven = (vec2(noise(vPlace * 6.0), noise(vPlace * 6.0 + 31.0)) - 0.5) * 0.1;
  vec3 bounced = reflect(way, normalize(vec3(uneven.x, 1.0, uneven.y)));
  vec2 toShine = normalize(uShineFrom.xz - vPlace);
  vec2 toward = normalize(bounced.xz);
  float aside = dot(toward, vec2(toShine.y, -toShine.x)) / uShineWide;
  float column = exp(-aside * aside) * step(0.0, dot(toward, toShine));
  float grazing = 0.05 + 0.95 * pow(1.0 - clamp(-way.y, 0.0, 1.0), 5.0);
  // Lo último que se sumó fue el sol, con su sombra ya puesta.
  float lit = clamp(directLight.color.r / max(directionalLights[0].color.r, 0.0001), 0.0, 1.0);
  reflectedLight.directSpecular += uShine * column * grazing * damp * lit;
}
#endif
`,
};
