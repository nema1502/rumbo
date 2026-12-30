// Las bandas negras del cine, arriba y abajo de la pantalla. Las dibuja la placa y no la página: así cambian en el mismo cuadro que la
// cámara, también cuando corta. Cuándo se cierran está en la planilla (../view/rail.ts).
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from "three";

/** La forma de una pantalla de cine: cuántas veces entra su alto en su ancho. */
const CINEMA = 2.39;

const VERTEX = /* glsl */ `
uniform float uHigh;
void main() {
  // Arriba o abajo (z), y de su borde de adentro (0) al de la pantalla (1).
  gl_Position = vec4(position.x, position.z * mix(1.0 - 2.0 * uHigh, 1.01, position.y), 0.0, 1.0);
}
`;

const SIDES = [1, -1] as const;

export class Bands {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly high = { value: 0 };

  constructor() {
    const shape = new BufferGeometry();
    const corners = SIDES.flatMap((side) => [[-1, 0, side], [1, 0, side], [-1, 1, side], [1, 1, side]].flat());
    shape.setAttribute("position", new BufferAttribute(Float32Array.from(corners), 3));
    // Las dos se ven de frente: la de abajo va al revés.
    shape.setIndex([0, 1, 2, 2, 1, 3, 4, 6, 5, 5, 6, 7]);
    const look = { transparent: true, depthTest: false, depthWrite: false };
    const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: "void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }", uniforms: { uHigh: this.high }, ...look });
    this.mesh = new Mesh(shape, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
  }

  /** `closed` va de 0, abiertas, a 1. En una pantalla parada, o más ancha que la del cine, no sobra nada. */
  step(closed: number, aspect: number): void {
    this.high.value = aspect < 1 ? 0 : Math.max(0, (1 - aspect / CINEMA) / 2) * closed;
    this.mesh.visible = this.high.value > 0;
  }
}
