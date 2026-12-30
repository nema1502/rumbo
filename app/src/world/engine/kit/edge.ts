// El filo: la raya de luz que dibuja a alguien cuando lo alumbran de atrás. Lo de adelante queda negro, y se lo reconoce por el
// contorno. La usa la medianoche de fin de año; con `uEdge` en 0 no suma nada, y todo sale igual que sin ella.
import { Color, Vector3, type IUniform } from "three";
import type { ShaderAdditions } from "./shader.ts";
import type { Point3 } from "./math.ts";

const EDGE_COLOR = "#FFC872";

export class Edge {
  readonly uniforms: { uEdge: IUniform<number>; uEdgeFrom: IUniform<Vector3>; uEdgeColor: IUniform<Color> } = {
    uEdge: { value: 0 },
    uEdgeFrom: { value: new Vector3(0, 1, 0) },
    uEdgeColor: { value: new Color(EDGE_COLOR) },
  };

  /** `strength` es cuánto brilla, y `from`, de dónde viene la luz: del otro lado no hay filo. */
  set(strength: number, from: Point3): void {
    this.uniforms.uEdge.value = strength;
    this.uniforms.uEdgeFrom.value.set(from.x, from.y, from.z);
  }
}

/** Va en cualquier material que reciba luz. */
export const EDGE_GLSL: ShaderAdditions = {
  common: "uniform float uEdge;\nuniform vec3 uEdgeFrom;\nuniform vec3 uEdgeColor;",
  emissivemap_fragment: /* glsl */ `
if (uEdge > 0.0) {
  vec3 toLight = normalize((viewMatrix * vec4(uEdgeFrom, 0.0)).xyz);
  float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  // Una raya bien marcada contra el borde, y un poco de luz que se mete para adentro.
  float outline = 1.25 * smoothstep(0.55, 0.9, grazing) + 0.04 * grazing * grazing;
  // Una cara plana mirada de costado sería toda borde: el filo va solo donde la forma se da vuelta.
  outline *= smoothstep(0.0015, 0.008, length(fwidth(normal)));
  totalEmissiveRadiance += uEdgeColor * outline * smoothstep(-0.6, 0.4, dot(normal, toLight)) * uEdge;
}
`,
};
