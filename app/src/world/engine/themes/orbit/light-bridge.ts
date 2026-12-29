// El puente de luz: placas que se encienden una tras otra desde el aro, con sus bordes más claros y una baranda finita.
import { MeshBasicMaterial, type BufferGeometry, type IUniform, type Material } from "three";
import { PLANK_STEP } from "../../compass/bridge.ts";
import type { Materials } from "../../kit/materials.ts";
import { patchShader } from "../../kit/shader.ts";
import { merged, plainBox } from "../../kit/shapes.ts";
import type { Plank } from "../theme.ts";

const HALF_WIDTH = 0.98;
const RAIL_HEIGHT = 0.5;
const LIGHT = "#8FF0E2";
const LIGHT_PALE = "#EFFFFB";

/** La placa, sus dos bordes, la baranda y el resplandor que deja a los costados, que es una lámina más ancha. */
const shape = (): BufferGeometry =>
  merged([
    plainBox(HALF_WIDTH * 2, 0.05, PLANK_STEP * 0.9, LIGHT),
    plainBox(HALF_WIDTH * 4, 0.01, PLANK_STEP, LIGHT, { y: -0.06 }),
    ...[-1, 1].flatMap((side) => [
      plainBox(0.07, 0.08, PLANK_STEP, LIGHT_PALE, { x: side * HALF_WIDTH, y: 0.02 }),
      plainBox(0.035, 0.035, PLANK_STEP, LIGHT_PALE, { x: side * HALF_WIDTH, y: RAIL_HEIGHT }),
    ]),
  ]);

/** Cuánto tapa cada parte: el borde y la baranda son macizos, la placa se trasluce y el resplandor se apaga afuera. */
const ALPHA_GLSL = /* glsl */ `
float across = abs(vOnPlank.x) / ${HALF_WIDTH.toFixed(3)};
float along = abs(vOnPlank.z) / ${(PLANK_STEP * 0.45).toFixed(3)};
float panel = 0.34 + 0.26 * smoothstep(0.62, 0.95, along) + 0.2 * smoothstep(0.4, 1.0, across);
float solid = step(0.945, across) * step(across, 1.05);
float glow = 0.3 * pow(clamp(2.0 - across, 0.0, 1.0), 2.0) * vOverVoid;
float isGlow = step(vOnPlank.y, -0.03);
diffuseColor.a = mix(mix(panel, 0.95, solid), glow, isGlow);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(1.0, 0.48, 0.08), vec3(1.0, 0.86, 0.55), solid), uGolden);
`;

const VARYINGS = "varying vec3 vOnPlank;\nvarying float vOverVoid;";
const GOLDEN = "uniform float uGolden;";
/** Sobre la tierra el resplandor no va, porque se le verían los bordes: entre estas dos distancias del centro aparece. */
const VOID = { from: 12.6, to: 14.4 };

const PLACE_GLSL = /* glsl */ `
vOnPlank = position;
vOverVoid = smoothstep(${VOID.from.toFixed(1)}, ${VOID.to.toFixed(1)}, instanceMatrix[3].z);
`;

function lightMaterial(golden: IUniform<number>): Material {
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  patchShader(material, {
    name: "rumbo-light-bridge",
    uniforms: { uGolden: golden },
    vertex: { common: VARYINGS, begin_vertex: PLACE_GLSL },
    fragment: { common: `${VARYINGS}\n${GOLDEN}`, color_fragment: ALPHA_GLSL },
  });
  return material;
}

export const createLightPlank = ({ golden }: Materials): Plank => ({ shape: shape(), material: lightMaterial(golden), curved: true });
