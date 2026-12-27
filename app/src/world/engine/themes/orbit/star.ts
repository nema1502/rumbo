// Cada voto, en el espacio, es una estrella: cinco puntas gorditas talladas como una piedra, con una cara clara y otra
// más oscura en cada una. Se recuesta un poco hacia atrás, porque siempre se la mira desde arriba.
import { BufferAttribute, BufferGeometry } from "three";
import { merged, painted, type Corner } from "../../kit/shapes.ts";
import type { VoteLight } from "../theme.ts";

const POINTS = 5;
const TIP = 0.42;
const VALLEY = 0.225;
const THICKNESS = 0.17;
const LEAN = -0.4;
/** El farol tiene el medio a esta altura, y los dos se acomodan igual en su columna. */
const CENTER_HEIGHT = 0.3;

/** Las diez esquinas, en el sentido del reloj: una punta, un valle. */
const corner = (index: number): Corner => {
  const angle = (index * Math.PI) / POINTS;
  const reach = index % 2 === 0 ? TIP : VALLEY;
  return [Math.sin(angle) * reach, Math.cos(angle) * reach];
};

/** Las caras de un lado de cada punta, adelante y atrás. */
function facets(side: 0 | 1, color: string): BufferGeometry {
  const triangles = Array.from({ length: POINTS }, (_, point) => {
    const [[ax, ay], [bx, by]] = [corner(point * 2 + side), corner(point * 2 + side + 1)];
    const front = [0, 0, THICKNESS, bx, by, 0, ax, ay, 0];
    const back = [0, 0, -THICKNESS, ax, ay, 0, bx, by, 0];
    return [...front, ...back];
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(triangles.flat()), 3));
  geometry.computeVertexNormals();
  return painted(geometry, color, { rx: LEAN, y: CENTER_HEIGHT });
}

export const createVoteStar = (): VoteLight => ({
  shape: merged([facets(0, "#FFC648"), facets(1, "#FFEFB0")]),
  glow: { color: "#FFCF73", size: 8 },
  // Adelante quedan en el vacío, entre el asteroide y el aro.
  sky: { near: 14.6, far: 18.4, low: -0.9 },
  hasFront: true,
});
