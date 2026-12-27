// Un lienzo que pinta la placa de video: un solo triángulo que lo cubre entero y un programa que decide el color de cada punto. Con
// esto se hacen las dos luces de la credencial, la de adentro (art.glsl.ts) y la de alrededor (aura.glsl.ts), sin ninguna librería.
// Si el celular no puede, devuelve null y queda el dibujo quieto que ya está en la página (GlowFrame.tsx).

export type Uniform = number | readonly number[];

export interface Pane {
  /** Cuánto mide, en px de CSS, y cuántos puntos lleva cada uno. */
  size(width: number, height: number, density: number): void;
  set(values: Record<string, Uniform>): void;
  picture(name: string, source: TexImageSource): void;
  draw(): void;
  /** Copia lo recién pintado, cuatro números por punto. Falso si la placa soltó el lienzo. */
  read(into: Uint8Array): boolean;
  /** `forGood`: el lienzo no se vuelve a usar, y se suelta también. */
  close(forGood?: boolean): void;
}

const VERTEX = "#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}";

/** El programa ya armado, o null si esta placa no lo entiende. */
function link(gl: WebGL2RenderingContext, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export function openPane(canvas: HTMLCanvasElement, fragment: string): Pane | null {
  // Sin placa de verdad el navegador la imita con el procesador, y ahí es mejor el dibujo quieto.
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  const program = gl && link(gl, fragment);
  if (!gl || !program) return null;
  gl.useProgram(program);

  /** Cada dato del programa sabe de qué tipo es: se le pasa un número o una lista, y nada más. */
  const setters = new Map<string, (value: Uniform) => void>();
  const units = new Map<string, number>();
  const pictures = new Map<string, WebGLTexture>();
  const count: number = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name, type } = gl.getActiveUniform(program, i)!;
    const at = gl.getUniformLocation(program, name);
    if (type === gl.SAMPLER_2D) {
      gl.uniform1i(at, units.size);
      units.set(name, units.size);
      continue;
    }
    const write = { [gl.FLOAT]: gl.uniform1fv, [gl.FLOAT_VEC2]: gl.uniform2fv, [gl.FLOAT_VEC3]: gl.uniform3fv, [gl.FLOAT_VEC4]: gl.uniform4fv }[type];
    if (write) setters.set(name.replace("[0]", ""), (value) => write.call(gl, at, typeof value === "number" ? [value] : value));
  }

  return {
    size(width, height, density) {
      const [wide, tall] = [Math.round(width * density), Math.round(height * density)];
      // Decirle a un lienzo su mismo tamaño lo arma de nuevo, y el video lo pide en cada cuadro.
      if (canvas.width !== wide || canvas.height !== tall) [canvas.width, canvas.height] = [wide, tall];
      gl.viewport(0, 0, canvas.width, canvas.height);
      this.set({ uSize: [width, height], uDensity: canvas.width / width });
    },
    set(values) {
      for (const name in values) setters.get(name)?.(values[name]!);
    },
    picture(name, source) {
      const unit = units.get(name);
      if (unit === undefined) return;
      if (!pictures.has(name)) pictures.set(name, gl.createTexture());
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, pictures.get(name)!);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    },
    draw: () => gl.drawArrays(gl.TRIANGLES, 0, 3),
    read(into) {
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, into);
      return !gl.isContextLost();
    },
    // Un lienzo de la página se puede volver a abrir: se suelta lo que ocupa memoria, no el lienzo.
    close(forGood = false) {
      for (const picture of pictures.values()) gl.deleteTexture(picture);
      gl.deleteProgram(program);
      if (forGood) gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
