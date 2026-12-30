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
 * Va en el material del suelo, que sabe a cuánto está del centro (`radius`), hacia dónde (`angle`), del sendero (`here.g`) y de la orilla
 * (`shore`). A ras del suelo todo lo que brilla atrás se estira para abajo: el reflejo es una columna que viene hacia quien mira, partida en
 * baldosas, que no están todas igual de derechas. Donde alguien hace sombra, no llega.
 */
export const WET_GLSL: ShaderAdditions = {
  common: "uniform float uWet;\nuniform vec3 uShine;\nuniform vec3 uShineFrom;\nuniform float uShineWide;",
  roughnessmap_fragment: /* glsl */ `
float damp = 0.0;
float paved = 0.0;
if (uWet > 0.0) {
  paved = max(1.0 - smoothstep(4.72, 4.78, radius), smoothstep(-0.02, 0.05, here.g) * smoothstep(0.1, 0.3, shore));
  damp = uWet * mix(0.3, 1.0, paved);
  diffuseColor.rgb *= mix(1.0, 0.17, uWet * mix(0.85, 1.0, paved));
}
`,
  lights_fragment_end: /* glsl */ `
#if NUM_DIR_LIGHTS > 0
if (damp > 0.0) {
  vec3 way = normalize(vec3(vPlace.x, ${GROUND_HEIGHT.toFixed(2)}, vPlace.y) - cameraPosition);
  // Cada baldosa, con su inclinación y su junta. En el sendero también las hay, más chicas.
  vec2 slabs = radius < 4.75 ? vec2(angle * 24.0 / 6.28318, radius / 0.6) : vPlace / 0.55;
  vec2 tilt = (vec2(grain(floor(slabs) + 3.7), grain(floor(slabs) + 9.1)) - 0.5) * paved;
  vec2 blur = max(fwidth(slabs), 0.001);
  vec2 seam = smoothstep(vec2(0.0), 0.03 + blur, 0.5 - abs(fract(slabs) - 0.5));
  vec3 bounced = reflect(way, normalize(vec3(tilt.x * 0.05, 1.0, tilt.y * 0.05)));
  vec2 toShine = uShineFrom.xz - vPlace;
  vec2 toward = normalize(bounced.xz);
  float aside = dot(toward, normalize(vec2(toShine.y, -toShine.x))) / uShineWide + tilt.x * 0.9;
  // Lo que está más alto que lo que esa baldosa espeja se ve cada vez menos: por eso junta más luz cerca de quien mira.
  float higher = max(0.0, atan(uShineFrom.y / length(toShine)) - 0.3 - atan(bounced.y / length(bounced.xz)));
  float column = exp(-aside * aside - higher * higher * 9.0) * step(0.0, dot(toward, toShine));
  float grazing = 0.04 + 0.96 * pow(1.0 - clamp(-way.y, 0.0, 1.0), 5.0);
  // Lo último que se sumó fue el sol, con su sombra ya puesta.
  float lit = clamp(directLight.color.r / max(directionalLights[0].color.r, 0.0001), 0.0, 1.0);
  reflectedLight.directSpecular += uShine * column * grazing * damp * lit * mix(1.0, mix(0.35, 1.0, seam.x * seam.y), paved);
}
#endif
`,
};
