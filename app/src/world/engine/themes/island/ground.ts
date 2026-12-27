// El suelo de la isla: fondo de mar, una playa que sube suave y un escalón de pasto.
import type { GroundLook } from "../../ground/terrain.ts";

export const ground: GroundLook = {
  relief: {
    floor: -0.9,
    steps: [
      { from: -1.1, to: -0.05, rise: 0.9 },
      { from: -0.05, to: 0.4, rise: 0.22 },
      { from: 0.52, to: 0.78, rise: 0.38 },
    ],
  },
  edge: -1,
  colors: {
    uPath: "#EADABC",
    uPathWorn: "#E3D1B1",
    uPlaza: "#F1EADA",
    uDial: "#1D2D41",
    uLamp: "#FFD495",
    uSandWet: "#DAC299",
    uSandDry: "#EAD7B3",
    uGrassDark: "#79BC9B",
    uGrass: "#8ECAA4",
    uGrassLight: "#A6D4A6",
    uGrassEdge: "#73AD95",
  },
  soil: /* glsl */ `
vec3 soilColor(float shore, float wide, float fine) {
  vec3 sand = mix(uSandWet, uSandDry, smoothstep(0.05, 0.35, shore));
  vec3 grass = mix(uGrassDark, uGrass, smoothstep(0.35, 0.65, wide * 0.7 + fine * 0.3));
  grass = mix(grass, uGrassLight, smoothstep(0.80, 0.84, fine) * 0.45);
  // El escalón: ahí el pasto termina en una franja más oscura.
  float onGrass = smoothstep(0.62, 0.68, shore);
  float onStep = smoothstep(0.50, 0.55, shore) * (1.0 - onGrass);
  return mix(mix(sand, grass, onGrass), uGrassEdge, onStep * 0.7);
}
`,
};
