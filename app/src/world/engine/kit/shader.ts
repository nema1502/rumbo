// three arma el sombreado de sus materiales con trozos que tienen nombre. Acá se les agrega lo nuestro a continuación del
// trozo que haga falta, en vez de escribir un material entero: así la luz, las sombras y el color siguen siendo los suyos.
import type { IUniform, Material } from "three";

/** Lo que se agrega después de cada trozo: { begin_vertex: "transformed.y = 1.;" }. */
export type ShaderAdditions = Record<string, string>;

export interface ShaderPatch {
  /** Un nombre propio: three reusa el programa de otro material con el mismo nombre. */
  name: string;
  uniforms: Record<string, IUniform>;
  vertex?: ShaderAdditions;
  fragment?: ShaderAdditions;
}

/**
 * `float grain()`: un grano parejo de 0 a 1, distinto en cada punto. En lo muy oscuro la pantalla tiene pocos tonos, y un resplandor que se
 * va de a poco se ve en escalones: sumándole menos de un tono, no.
 */
export const GRAIN_GLSL = "float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }";

export function patchShader(material: Material, { name, uniforms, vertex = {}, fragment = {} }: ShaderPatch): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = withAdditions(shader.vertexShader, vertex);
    shader.fragmentShader = withAdditions(shader.fragmentShader, fragment);
  };
  material.customProgramCacheKey = () => name;
}

function withAdditions(source: string, additions: ShaderAdditions): string {
  let result = source;
  for (const [chunk, code] of Object.entries(additions)) {
    const include = `#include <${chunk}>`;
    if (!result.includes(include)) throw new Error(`El material no tiene el trozo ${chunk}`);
    result = result.replace(include, () => `${include}\n${code}`);
  }
  return result;
}
