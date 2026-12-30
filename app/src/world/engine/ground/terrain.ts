// El piso de la isla: una tela plana que la placa dobla según la grilla (field.ts) y pinta con el suelo de cada mundo.
// Encima van los senderos, la plaza y el dial de la brújula, que son los mismos en todos.
import { Color, DataTexture, HalfFloatType, LinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, RGBAFormat } from "three";
import { GILT_GLSL } from "../kit/materials.ts";
import { patchShader } from "../kit/shader.ts";
import { FIELD_CELLS, IslandField } from "./field.ts";
import { colorDeclarations, FIELD_GLSL, type WorldUniforms } from "./glsl.ts";
import { glslNumber, heightOf, reliefGlsl, type Relief } from "./relief.ts";
import { Wet, WET_GLSL } from "./wet.ts";

/** Los colores que usa el piso de cualquier mundo: el sendero y sus partes gastadas, la plaza, el dial y la luz de noche. */
type CommonColors = Record<"uPath" | "uPathWorn" | "uPlaza" | "uDial" | "uLamp", string>;

/** Cómo es el suelo de un mundo. */
export interface GroundLook {
  relief: Relief;
  /** Hasta dónde llega, contado desde la orilla: con playa sigue un trecho abajo del agua. */
  edge: number;
  /** Los colores por su nombre en la placa: los de todos, más los que use `soil`. */
  colors: CommonColors & Record<string, string>;
  /** `vec3 soilColor(float shore, float wide, float fine)`: el color según la distancia a la orilla y dos ruidos. */
  soil: string;
}

/** El lado de la tela y en cuántos cuadraditos se parte: con menos, la playa se ve quebrada. */
const CLOTH_SIZE = 28;
const CLOTH_CELLS = 190;

const DIAL_GLSL = /* glsl */ `
// A cuánto está la marca más cercana, con "count" marcas repartidas en la vuelta.
float toNearestMark(float angle, float count, float radius) {
  return abs(fract(angle * count / 6.28318 + 0.5) - 0.5) / count * 6.28318 * radius;
}

// El dial, pintado en la plaza: ocho marcas largas, cuarenta cortas y el aro que las encierra.
float dialInk(float angle, float radius) {
  float longMark = 1.0 - smoothstep(0.045, 0.075, toNearestMark(angle, 8.0, radius));
  float shortMark = 1.0 - smoothstep(0.022, 0.045, toNearestMark(angle, 40.0, radius));
  float marks = max(longMark * step(3.75, radius), shortMark * step(4.02, radius)) * step(radius, 4.3);
  return max(marks, smoothstep(4.30, 4.34, radius) * (1.0 - smoothstep(4.50, 4.54, radius)));
}
`;

const PAINT_GLSL = /* glsl */ `
vec4 here = fieldAt(vPlace);
float shore = here.r;
if (shore < GROUND_EDGE) discard;
float wide = noise(vPlace * 0.9);
float fine = noise(vPlace * 3.1 + 7.0);
vec3 soil = soilColor(shore, wide, fine);

vec3 path = mix(uPath, uPathWorn, step(0.55, fine));
soil = mix(soil, path, smoothstep(-0.02, 0.05, here.g) * smoothstep(0.1, 0.3, shore));

float radius = length(vPlace);
float angle = atan(vPlace.x, vPlace.y);
vec3 slab = uPlaza * mix(0.95, 1.02, step(0.5, fract(angle * 48.0 / 6.28318)));
soil = mix(soil, slab, 1.0 - smoothstep(4.72, 4.78, radius));
diffuseColor.rgb = mix(soil, uDial, dialInk(angle, radius) * 0.82);
${GILT_GLSL.color}
`;

/** La tela no sabe para dónde mira cada punto después de doblarla: se saca de la grilla, mirando a los costados. */
const NORMAL_GLSL = /* glsl */ `
vec2 aside = vec2(0.13, 0.0);
float slopeX = reliefHeight(fieldAt(vPlace + aside.xy).r) - reliefHeight(fieldAt(vPlace - aside.xy).r);
float slopeZ = reliefHeight(fieldAt(vPlace + aside.yx).r) - reliefHeight(fieldAt(vPlace - aside.yx).r);
vec3 upward = normalize(vec3(-slopeX, 2.0 * aside.x, -slopeZ));
normal = normalize((viewMatrix * vec4(upward, 0.0)).xyz);
`;

export class Terrain {
  readonly field = new IslandField();
  readonly mesh: Mesh;
  readonly uniforms: WorldUniforms;
  readonly wet = new Wet();
  private readonly relief: Relief;

  /** `gilt` es el de los materiales de la isla: a las doce el piso y lo que está encima se van juntos al negro y oro. */
  constructor({ relief, edge, colors, soil }: GroundLook, gilt: { value: number } = { value: 0 }) {
    this.relief = relief;
    this.uniforms = { uField: { value: fieldTexture(this.field) }, uTime: { value: 0 }, uNight: { value: 0 } };
    const material = new MeshStandardMaterial({ roughness: 0.92 });
    const shared = [FIELD_GLSL, reliefGlsl(relief), "varying vec2 vPlace;"].join("\n");
    patchShader(material, {
      name: "rumbo-ground",
      uniforms: { ...this.uniforms, ...colorUniforms(colors), uGilt: gilt, ...this.wet.uniforms },
      vertex: {
        common: shared,
        begin_vertex: "vPlace = position.xz;\ntransformed.y = reliefHeight(fieldAt(vPlace).r);",
      },
      fragment: {
        ...WET_GLSL,
        common: [
          `#define GROUND_EDGE ${glslNumber(edge)}`,
          shared,
          GILT_GLSL.common,
          WET_GLSL.common!,
          colorDeclarations(Object.keys(colors)),
          DIAL_GLSL,
          soil,
        ].join("\n"),
        color_fragment: PAINT_GLSL,
        normal_fragment_begin: NORMAL_GLSL,
        emissivemap_fragment: "totalEmissiveRadiance += diffuseColor.rgb * uLamp * here.b * uNight * 1.5;",
      },
    });
    const cloth = new PlaneGeometry(CLOTH_SIZE, CLOTH_SIZE, CLOTH_CELLS, CLOTH_CELLS).rotateX(-Math.PI / 2);
    this.mesh = new Mesh(cloth, material);
    this.mesh.receiveShadow = true;
  }

  heightAt(x: number, z: number): number {
    return heightOf(this.relief, this.field.shoreAt(x, z));
  }

  /** Lleva la grilla a la placa, si cambió. */
  upload(): void {
    if (!this.field.stale) return;
    this.field.compute();
    this.uniforms.uField.value.needsUpdate = true;
  }
}

const colorUniforms = (colors: Record<string, string>): Record<string, { value: Color }> =>
  Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, { value: new Color(color) }]));

function fieldTexture(field: IslandField): DataTexture {
  // De 16 bits: la placa promedia entre casilleros en todos los equipos, y con los de 32 no.
  const texture = new DataTexture(field.texels, FIELD_CELLS, FIELD_CELLS, RGBAFormat, HalfFloatType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  return texture;
}
