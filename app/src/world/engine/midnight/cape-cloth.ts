// La tela de una capa: el molde, cómo la dobla la placa siguiendo sus cuatro nudos, y de qué es. Quién la lleva y qué viento hay está en
// capes.ts.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, MeshDepthMaterial, MeshStandardMaterial, type IUniform } from "three";
import { EDGE_GLSL, type Edge } from "../kit/edge.ts";
import { lerp } from "../kit/math.ts";
import { patchShader } from "../kit/shader.ts";

/** Hasta dónde llegan, de lo largo de la tela, el cuello parado y el hombro. De ahí para abajo cuelga. */
const COLLAR = 0.1;
const SHOULDER = 0.24;
/** El hombro, contado desde los pies y sin contar lo que estira la capa: a qué altura está y cuánto se abre a los costados y para atrás. */
const CUT = { height: 0.535, wide: 0.29, deep: 0.18, length: 0.51 };
/** Cuánto abraza, para cada lado, desde el medio de la espalda. En radianes. */
const WRAP = 1.8;
/** Una punta del ruedo va doblada hacia afuera, y ahí se ve el forro. Desde qué lugar del ruedo, y hasta qué altura del borde. */
const FLAP = { from: 0.22, up: 0.42 };
/** Lo que mide la media vuelta: con esto la tela se piensa como si estuviera estirada en una mesa. */
const HALF_ROUND = 0.62;

const f = (value: number): string => value.toFixed(4);

const CLOTH_GLSL = /* glsl */ `
attribute float brim;
attribute vec3 lining;
// Cuánto se corre cada nudo. Y en el último número: su compás, su largo, cuánto le falta para alcanzar a quien se da vuelta, y si abajo hay
// una falda.
attribute vec4 bend1;
attribute vec4 bend2;
attribute vec4 bend3;
attribute vec4 bend4;
uniform float uSince;

vec3 bendAt(float down) {
  float knot = min(down, 0.9999) * 4.0;
  vec3 above = knot < 1.0 ? vec3(0.0) : knot < 2.0 ? bend1.xyz : knot < 3.0 ? bend2.xyz : bend3.xyz;
  vec3 below = knot < 1.0 ? bend1.xyz : knot < 2.0 ? bend2.xyz : knot < 3.0 ? bend3.xyz : bend4.xyz;
  return mix(above, below, fract(knot));
}

// Un punto de la tela: x es la vuelta, de -1 a 1, e y, qué tan abajo, de 0 a 1.
vec3 capeAt(vec2 at) {
  float turn = at.x * ${f(WRAP)};
  vec3 outward = vec3(sin(turn), 0.0, -cos(turn));
  vec3 neck = outward * vec3(0.118, 0.0, 0.112) + vec3(0.0, 0.612, 0.0);
  if (at.y < ${f(COLLAR)}) {
    vec3 top = outward * vec3(0.168, 0.0, 0.165) + vec3(0.0, mix(0.705, 0.64, at.x * at.x), 0.0);
    return mix(top, neck, at.y / ${f(COLLAR)});
  }
  vec3 shoulder = outward * vec3(${f(CUT.wide)}, 0.0, ${f(CUT.deep)}) + vec3(0.0, ${f(CUT.height)}, 0.0);
  if (at.y < ${f(SHOULDER)}) {
    float over = (at.y - ${f(COLLAR)}) / ${f(SHOULDER - COLLAR)} * 1.5708;
    return vec3(mix(neck.x, shoulder.x, sin(over)), mix(neck.y, shoulder.y, 1.0 - cos(over)), mix(neck.z, shoulder.z, sin(over)));
  }
  float down = (at.y - ${f(SHOULDER)}) / ${f(1 - SHOULDER)};
  float beat = bend1.w;
  float piece = down / 8.0;
  vec3 place = shoulder;
  for (int i = 0; i < 8; i++) {
    float here = piece * (float(i) + 0.5);
    vec3 bend = bendAt(here);
    float force = min(length(bend.xz) + 0.6 * abs(bend.y), 1.5);
    // Una onda que baja: en calma respira apenas, y con viento flamea.
    float wave = 0.1 * sin(uSince * 3.1 + beat - 2.6 * here - 1.3 * at.x) + 0.3 * force * sin(uSince * 14.0 + beat * 2.0 - 8.0 * here + 3.5 * at.x);
    vec3 way = vec3(0.0, -1.0, 0.0) + outward * (0.21 + wave * here) + bend + vec3(cos(turn), 0.0, sin(turn)) * bend3.w * here;
    // Adentro está el cuerpo: contra él se apoya, y no lo atraviesa.
    way -= outward * min(dot(way, outward) - 0.03, 0.0);
    place += normalize(way) * piece * ${f(CUT.length)} * bend2.w;
  }
  // Lo de abajo no asoma: la tela pasa por afuera del cuerpo, y de la falda.
  float body = mix(0.235, mix(0.25, 0.345, bend4.w), smoothstep(0.42, 0.16, place.y));
  place += outward * max(0.0, body - dot(place, outward)) * smoothstep(0.0, 0.25, down);
  // Los pliegues nacen del hombro y se abren hacia el ruedo, que sube y baja con ellos.
  float pleat = cos(at.x * 15.0 + beat + 0.4 * sin(uSince * 0.9 + beat));
  return place + (outward * 0.032 + vec3(0.0, 0.013, 0.0)) * pleat * down * min(bend2.w, 1.0);
}

vec3 outOf(vec2 at) {
  vec3 across = capeAt(at + vec2(0.025, 0.0)) - capeAt(at - vec2(0.025, 0.0));
  vec3 down = capeAt(at + vec2(0.0, 0.02)) - capeAt(at - vec2(0.0, 0.02));
  return normalize(cross(across, down) + vec3(0.0, 0.0, -1e-6));
}

// La punta doblada se separa de la tela cuanto más lejos está de su doblez.
vec3 clothAt(vec3 at) {
  vec3 place = capeAt(at.xy);
  return at.z > 0.0 ? place + outOf(at.xy) * (0.006 + at.z * 0.55) : place;
}
`;

const PAINT_GLSL = /* glsl */ `
float trim = 1.0 - smoothstep(0.024, 0.031, vBrim);
diffuseColor.rgb = mix(gl_FrontFacing ? uCloth : vLining, uTrim, trim);
`;

/** El ruedo es de oro y brilla con la luz de atrás, más donde la tela se dobla; el forro la deja pasar. Lo negro es raso: la luz le corre por los
 * pliegues, y nada más. */
const SHINE_GLSL = /* glsl */ `
float turned = abs(normal.x);
vec3 lit = vLining * uThrough * (0.6 + 0.7 * turned) * mix(0.55, 1.15, smoothstep(0.16, 0.03, vBrim));
totalEmissiveRadiance += mix(gl_FrontFacing ? vec3(0.0) : lit, uTrim * uGleam * (0.55 + 1.1 * turned * turned), trim);
if (uEdge > 0.0) {
  vec3 toLight = normalize((viewMatrix * vec4(uEdgeFrom, 0.0)).xyz);
  float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float sheen = 0.9 * smoothstep(0.78, 0.98, grazing) + 0.05 * grazing * grazing;
  totalEmissiveRadiance += uEdgeColor * sheen * smoothstep(-0.6, 0.4, dot(normal, toLight)) * uEdge * (gl_FrontFacing ? 1.0 : 0.25);
}
`;

const VARYINGS = "varying float vBrim;\nvarying vec3 vLining;";

/** Lo que cambia en cada cuadro: el segundo, cuánta luz pasa por el forro y cuánto brilla el ruedo. */
type ClothUniforms = Record<"uSince" | "uThrough" | "uGleam", IUniform<number>>;

export function clothMaterial(uniforms: ClothUniforms, edge: Edge): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide });
  patchShader(material, {
    name: "rumbo-cape",
    uniforms: { ...uniforms, ...edge.uniforms, uCloth: { value: new Color("#0D0B10") }, uTrim: { value: new Color("#F5C451") } },
    vertex: {
      common: `${VARYINGS}\n${CLOTH_GLSL}`,
      beginnormal_vertex: "objectNormal = outOf(position.xy) * normal.x;",
      begin_vertex: "transformed = clothAt(position);\nvBrim = brim;\nvLining = lining;",
    },
    fragment: {
      common: `${VARYINGS}\nuniform vec3 uCloth;\nuniform vec3 uTrim;\nuniform float uThrough;\nuniform float uGleam;\n${EDGE_GLSL.common}`,
      color_fragment: PAINT_GLSL,
      emissivemap_fragment: SHINE_GLSL,
    },
  });
  return material;
}

/** La sombra se calcula con otro material, que también tiene que doblar la tela. */
export function shadowMaterial(since: IUniform<number>): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ side: DoubleSide });
  patchShader(material, { name: "rumbo-cape-shadow", uniforms: { uSince: since }, vertex: { common: CLOTH_GLSL, begin_vertex: "transformed = clothAt(position);" } });
  return material;
}

// ---------- El molde ----------

/** Un punto del molde: la vuelta, qué tan abajo va, cuánto está de su doblez, a cuánto queda del borde y de qué lado es. */
type Stitch = readonly [around: number, down: number, fold: number, brim: number, side: 1 | -1];

const AROUND = 24;
const ROWS = [0, 0.05, COLLAR, 0.14, 0.185, SHOULDER, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.88, 0.95, 1];
const FLAP_GRID = { along: 10, across: 6 };

/** Lo que cuelga, como si estuviera estirado en una mesa: a cuánto del medio de la espalda y a cuánto del hombro. */
const flat = (around: number, hang: number): readonly [number, number] => [around * HALF_ROUND, hang * CUT.length];

export function capeShape(): BufferGeometry {
  const stitches: Stitch[] = [];
  const index: number[] = [];
  const weave = (columns: number, rows: number, stitch: (column: number, row: number) => Stitch): void => {
    const start = stitches.length;
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) stitches.push(stitch(column, row));
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const at = start + row * (columns + 1) + column;
        index.push(at, at + 1, at + columns + 1, at + columns + 1, at + 1, at + columns + 2);
      }
    }
  };
  weave(AROUND, ROWS.length - 1, (column, row) => {
    const around = (column / AROUND) * 2 - 1;
    const reach = ROWS[row]!;
    const hang = Math.max(0, (reach - SHOULDER) / (1 - SHOULDER));
    // Donde empieza la punta doblada, la tela termina en el doblez.
    const until = around <= FLAP.from ? 1 : lerp(1, FLAP.up, (around - FLAP.from) / (1 - FLAP.from));
    const [x, y] = flat(around, hang * until);
    const brim = Math.min(CUT.length - y, HALF_ROUND - Math.abs(x));
    return [around, reach <= SHOULDER ? reach : SHOULDER + hang * until * (1 - SHOULDER), 0, brim, 1];
  });
  const [from, to, tip] = [flat(FLAP.from, 1), flat(1, FLAP.up), flat(1, 1)];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const along = [(to[0] - from[0]) / length, (to[1] - from[1]) / length] as const;
  weave(FLAP_GRID.along, FLAP_GRID.across, (column, row) => {
    const share = column / FLAP_GRID.along;
    const toTip = row / FLAP_GRID.across;
    const x = lerp(lerp(from[0], to[0], share), tip[0], toTip);
    const y = lerp(lerp(from[1], to[1], share), tip[1], toTip);
    // Doblar es espejar en la línea del doblez.
    const run = (x - from[0]) * along[0] + (y - from[1]) * along[1];
    const [footX, footY] = [from[0] + along[0] * run, from[1] + along[1] * run];
    const brim = Math.min(CUT.length - y, HALF_ROUND - x);
    const [mirroredX, mirroredY] = [2 * footX - x, 2 * footY - y];
    return [mirroredX / HALF_ROUND, SHOULDER + (mirroredY / CUT.length) * (1 - SHOULDER), Math.hypot(x - footX, y - footY), brim, -1];
  });
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(Float32Array.from(stitches.flatMap(([around, down, fold]) => [around, down, fold])), 3));
  shape.setAttribute("normal", new BufferAttribute(Float32Array.from(stitches.flatMap(([, , , , side]) => [side, 0, 0])), 3));
  shape.setAttribute("brim", new BufferAttribute(Float32Array.from(stitches.map(([, , , brim]) => brim)), 1));
  shape.setIndex(index);
  return shape;
}
