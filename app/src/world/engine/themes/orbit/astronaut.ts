// Lo que lleva puesto quien todavía espera en el aro: un casco redondo de vidrio, donde entran también el sombrero y el
// chulo, y su cuello. Se los saca al pasar la puerta (crowd/pose.ts).
import { Color, MeshStandardMaterial, type Material } from "three";
import { HEAD_HEIGHT } from "../../crowd/parts.ts";
import { ACCENT, CREAM, WHITE } from "../../kit/palette.ts";
import { patchShader } from "../../kit/shader.ts";
import { lathe, merged, sphere } from "../../kit/shapes.ts";
import type { OutsideLook } from "../theme.ts";

const GLASS_RADIUS = 0.41;

const glass = () => merged([sphere(GLASS_RADIUS, WHITE, { y: HEAD_HEIGHT + 0.05 }, 16)]);

/** Pocas caras: se dibuja una vez por persona. */
const collar = () =>
  merged([
    lathe([[0.2, -0.05], [0.27, -0.05], [0.295, 0], [0.27, 0.05], [0.2, 0.06]], CREAM, { y: HEAD_HEIGHT - 0.28 }, 14),
    lathe([[0.262, -0.1], [0.284, -0.075], [0.272, -0.045]], ACCENT, { y: HEAD_HEIGHT - 0.28 }, 14),
  ]);

/** Vidrio de dibujo: casi nada en el medio, claro contra el borde y un reflejo arriba a la izquierda. */
function glassMaterial(): Material {
  const material = new MeshStandardMaterial({ color: "#CFE6FF", roughness: 0.2, transparent: true, depthWrite: false });
  patchShader(material, {
    name: "rumbo-glass",
    uniforms: { uShine: { value: new Color("#EAF6FF") } },
    fragment: {
      common: "uniform vec3 uShine;",
      emissivemap_fragment: /* glsl */ `
float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
float shine = smoothstep(0.935, 0.965, dot(normal, normalize(vec3(-0.5, 0.62, 0.6))));
diffuseColor.a = clamp(0.1 + 0.7 * edge * edge + shine * 0.75, 0.0, 1.0);
totalEmissiveRadiance += uShine * (edge * edge * 0.35 + shine * 0.8);
`,
    },
  });
  return material;
}

export const astronaut: OutsideLook = {
  wear: [
    { name: "collar", shape: collar },
    { name: "glass", shape: glass, material: glassMaterial },
  ],
  hover: 0.2,
};
