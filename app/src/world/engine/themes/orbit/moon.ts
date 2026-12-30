// La luna, con sus cráteres siempre en el mismo sitio.
import { Color, Mesh, SphereGeometry, type IUniform } from "three";
import { ballMaterial } from "./sunlit.ts";

const ROCK = "#A79CC6";

const CRATERS_GLSL = /* glsl */ `
  // Hacia dónde está cada cráter, y su tamaño.
  const vec4 CRATERS[6] = vec4[6](
    vec4(-0.45, 0.35, 0.82, 0.34), vec4(0.3, 0.1, 0.95, 0.24), vec4(-0.1, -0.45, 0.89, 0.28),
    vec4(0.55, 0.6, 0.58, 0.2), vec4(-0.75, -0.15, 0.64, 0.2), vec4(0.5, -0.5, 0.7, 0.16)
  );
  vec3 color = uRock;
  for (int i = 0; i < 6; i++) {
    float away = distance(vOnBall, normalize(CRATERS[i].xyz)) / CRATERS[i].w;
    float hole = 1.0 - smoothstep(0.7, 0.85, away);
    float ring = smoothstep(0.78, 0.9, away) * (1.0 - smoothstep(0.98, 1.12, away));
    color *= 1.0 - 0.24 * hole + 0.22 * ring;
  }
  return vec4(sunlit(color, vFacing), 1.0);
`;

export const createMoon = (radius: number, golden: IUniform<number>): Mesh =>
  new Mesh(new SphereGeometry(radius, 32, 24), ballMaterial(CRATERS_GLSL, { uRock: { value: new Color(ROCK) } }, golden));
