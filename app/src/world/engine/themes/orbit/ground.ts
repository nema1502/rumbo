// El suelo del asteroide: pasto menta, una franja de arena de luna con sus cráteres, y un borde que se dobla hacia abajo
// y se junta con la panza de roca (belly.ts).
import type { GroundLook } from "../../ground/terrain.ts";

/** Dónde termina el suelo y a qué altura, contado desde la orilla. Atrás de ese borde, escondida, empieza la panza. */
export const EDGE = -0.46;
export const EDGE_HEIGHT = -1.65;
/** El color de la roca, arriba y en lo hondo. */
export const ROCK = "#9A8FBC";
export const ROCK_DEEP = "#4A3F78";

export const ground: GroundLook = {
  relief: {
    floor: EDGE_HEIGHT,
    steps: [
      // Empieza a subir un poco adentro del borde: así el borde sale parejo, y no en serrucho.
      { from: EDGE + 0.1, to: 0, rise: 0.9 },
      { from: -0.14, to: 0.16, rise: 0.86 },
      { from: 0.05, to: 0.42, rise: 0.11 },
      { from: 0.52, to: 0.78, rise: 0.38 },
    ],
  },
  edge: EDGE,
  colors: {
    uPath: "#E9E2EE",
    uPathWorn: "#DAD0E4",
    uPlaza: "#F1E8DB",
    uDial: "#1D2D41",
    uLamp: "#FFD495",
    uMoon: "#CDC4E0",
    uMoonDark: "#A298C2",
    uMoonLight: "#E8E2F4",
    uRock: ROCK,
    uGrassDark: "#4FA793",
    uGrass: "#66BEA6",
    uGrassLight: "#87D4BC",
    uGrassEdge: "#3F8F82",
  },
  soil: /* glsl */ `
// Un cráter por casillero, en cualquier parte de él. Negativo es el hoyo, y positivo, el borde levantado.
float crater(vec2 place) {
  vec2 cell = floor(place);
  vec2 center = cell + 0.3 + 0.4 * vec2(grain(cell + 1.7), grain(cell + 8.3));
  float size = 0.1 + 0.2 * grain(cell + 4.1);
  float away = distance(place, center) / size;
  float hole = 1.0 - smoothstep(0.55, 0.8, away);
  float ring = smoothstep(0.72, 0.9, away) * (1.0 - smoothstep(1.0, 1.25, away));
  return ring * 0.7 - hole;
}

vec3 soilColor(float shore, float wide, float fine) {
  // En la bajada los cráteres se estirarían: van solo donde el suelo es parejo.
  float level = smoothstep(0.02, 0.14, shore);
  float pit = crater(vPlace * 1.25) * level;
  vec3 moon = mix(uMoonDark, uMoon, smoothstep(-0.2, 0.12, shore));
  moon = mix(moon, uMoonDark, max(0.0, -pit) * 0.75);
  moon = mix(moon, uMoonLight, max(0.0, pit) * 0.8 + step(0.72, fine) * 0.2 * level);
  // Hacia abajo se va volviendo la roca de la panza.
  vec3 rock = uRock * mix(0.5, 0.92, smoothstep(-0.42, -0.2, shore));
  moon = mix(rock, moon, smoothstep(-0.2, -0.08, shore + (fine - 0.5) * 0.12));
  vec3 grass = mix(uGrassDark, uGrass, smoothstep(0.35, 0.65, wide * 0.7 + fine * 0.3));
  grass = mix(grass, uGrassLight, smoothstep(0.80, 0.84, fine) * 0.5);
  // El escalón: ahí el pasto termina en una franja más oscura.
  float onGrass = smoothstep(0.62, 0.68, shore);
  float onStep = smoothstep(0.50, 0.55, shore) * (1.0 - onGrass);
  return mix(mix(moon, grass, onGrass), uGrassEdge, onStep * 0.75);
}
`,
};
