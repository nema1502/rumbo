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
