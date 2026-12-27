// La panza de roca que le cuelga al asteroide. Es otra tela plana que la placa dobla hacia abajo según la misma grilla que
// el suelo: cuando la tierra crece con un lugar nuevo, la roca crece con ella. Va en pocas caras y sin suavizar, para que
// se vea tallada.
import { Color, DoubleSide, Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { colorDeclarations, FIELD_GLSL, type WorldUniforms } from "../../ground/glsl.ts";
import { glslNumber } from "../../ground/relief.ts";
import { patchShader } from "../../kit/shader.ts";
import { between } from "../../kit/random.ts";
import { EDGE, EDGE_HEIGHT, ROCK, ROCK_DEEP } from "./ground.ts";

/** El lado de la tela y en cuántos cuadraditos se parte. Con más, las caras serían tan chicas que no se verían. */
const CLOTH_SIZE = 30;
const CLOTH_CELLS = 46;

/** Empieza un poco más adentro que el borde del suelo, y más arriba: así el borde tapa la unión. */
const INSET = 0.08;
const START = EDGE_HEIGHT + 0.1;

const SHAPE_GLSL = /* glsl */ `
varying vec2 vPlace;
varying float vHeight;

// Baja rápido en la orilla y después se achata; las vetas de ruido le dan los picos.
float bellyHeight(vec2 place) {
  float inside = fieldAt(place).r - (${glslNumber(EDGE + INSET)});
  float ridges = noise(place * 0.62 + 3.0) * 0.65 + noise(place * 1.5 + 9.0) * 0.35;
  float depth = 4.9 * (1.0 - exp(-max(inside, 0.0) * 0.8));
  float hanging = smoothstep(0.3, 2.4, inside) * (ridges - 0.32) * 5.4;
  return ${glslNumber(START)} - min(inside, 0.0) - depth - hanging;
}
`;

const PAINT_GLSL = /* glsl */ `
if (fieldAt(vPlace).r < ${glslNumber(EDGE + INSET)}) discard;
float sunk = smoothstep(-1.6, -7.5, vHeight);
vec3 rock = mix(uRock, uRockDeep, sunk);
// Las capas de la piedra
float layer = sin(vHeight * 5.0 + noise(vPlace * 0.8) * 5.0);
rock *= 1.0 + 0.09 * smoothstep(0.2, 0.7, layer) - 0.07 * smoothstep(0.2, 0.7, -layer);
diffuseColor.rgb = rock;
`;

export function createBelly(uniforms: WorldUniforms): Mesh {
  // De los dos lados: si entre la roca y el suelo queda una rendija, se ve más roca y no el cielo.
  const material = new MeshStandardMaterial({ roughness: 0.95, flatShading: true, side: DoubleSide });
  const shared = [FIELD_GLSL, SHAPE_GLSL].join("\n");
  patchShader(material, {
    name: "rumbo-belly",
    uniforms: { ...uniforms, uRock: { value: new Color(ROCK) }, uRockDeep: { value: new Color(ROCK_DEEP) } },
    vertex: {
      common: shared,
      begin_vertex: "vPlace = position.xz;\nvHeight = bellyHeight(vPlace);\ntransformed.y = vHeight;",
    },
    fragment: {
      common: [shared, colorDeclarations(["uRock", "uRockDeep"])].join("\n"),
      color_fragment: PAINT_GLSL,
    },
  });
  // Mirando hacia abajo: de arriba la tapa el suelo.
  const cloth = new PlaneGeometry(CLOTH_SIZE, CLOTH_SIZE, CLOTH_CELLS, CLOTH_CELLS).rotateX(Math.PI / 2);
  shuffle(cloth);
  const mesh = new Mesh(cloth, material);
  // Los picos los pone la placa: three no sabe hasta dónde llega, y dejaría de dibujarla antes de tiempo.
  mesh.frustumCulled = false;
  return mesh;
}

/** Corre cada esquina un poco para cualquier lado: en una grilla pareja, la roca parecería un tejido. */
function shuffle(cloth: PlaneGeometry): void {
  const points = cloth.getAttribute("position");
  const loose = (CLOTH_SIZE / CLOTH_CELLS) * 0.36;
  for (let i = 0; i < points.count; i++) {
    points.setX(i, points.getX(i) + between(-loose, loose));
    points.setZ(i, points.getZ(i) + between(-loose, loose));
  }
}
