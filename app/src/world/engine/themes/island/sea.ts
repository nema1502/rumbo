// El mar de la isla: dos manchas de color que se cruzan, más claro cerca de la playa, con su espuma. Todo sale de la
// grilla de la isla (ground/field.ts): cuando crece la tierra, la espuma se corre con ella.
import { CircleGeometry, Color, Mesh, MeshLambertMaterial } from "three";
import { colorDeclarations, FIELD_GLSL, type WorldUniforms } from "../../ground/glsl.ts";
import type { Point } from "../../kit/math.ts";
import { patchShader } from "../../kit/shader.ts";
import type { Tick } from "../../kit/tick.ts";
import { SEA_RADIUS } from "../../layout.ts";
import { colorAt, type ByMoment } from "../../view/daylight.ts";
import { Ripples, RIPPLES_GLSL } from "../ripples.ts";
import type { Surroundings } from "../theme.ts";

const COLOR_NAMES = ["uDeep", "uMiddle", "uShallow", "uFoam"] as const;
type SeaColor = (typeof COLOR_NAMES)[number];

const COLORS: Record<SeaColor, ByMoment<string>> = {
  uDeep: ["#28708D", "#1F6E8C", "#2A6CA0", "#1F547E", "#0F2C49"],
  uMiddle: ["#3D92A6", "#2F87A0", "#4C8DBC", "#396E96", "#173C5C"],
  uShallow: ["#9BD8CB", "#7ED0CB", "#A9D0D2", "#7FA8AF", "#2C6E80"],
  uFoam: ["#FFF6E8", "#FFFFFF", "#FFE9DC", "#D6D8D9", "#9FC6D6"],
};

/** El agua de la noche dorada de fin de año: negra, con la luz de los fuegos en la espuma. */
const GOLDEN: Record<SeaColor, string> = { uDeep: "#0A0907", uMiddle: "#17110A", uShallow: "#5A3A12", uFoam: "#FFD590" };

const FOAM_GLSL = /* glsl */ `
const vec3 LAMP = vec3(1.0, 0.62, 0.28);

// La línea de la orilla, que respira.
float shoreFoam(float shore, float angle, float quick) {
  float breath = sin(uTime * 1.15 + angle * 3.0) * 0.10;
  return smoothstep(-0.46 + breath, -0.38 + breath, shore + (quick - 0.5) * 0.22);
}

// Dos olas que vienen de afuera, se afinan y se deshacen al llegar.
float waveFoam(float shore, float middle, float quick) {
  float foam = 0.0;
  for (int i = 0; i < 2; i++) {
    float trip = fract(uTime * 0.13 + float(i) * 0.5);
    float crest = mix(-2.7, -0.55, trip);
    float width = 0.05 + 0.05 * sin(trip * 3.1416);
    float line = 1.0 - smoothstep(width, width + 0.05, abs(shore + (middle - 0.5) * 0.8 - crest));
    foam = max(foam, line * smoothstep(0.0, 0.3, trip) * (1.0 - smoothstep(0.8, 1.0, trip)));
  }
  return foam * step(0.36, quick) * 0.85;
}

// Contra el aro.
float rimFoam(float radius, float angle, float quick) {
  float edge = radius + (quick - 0.5) * 0.35 + sin(uTime * 1.1 + angle * 9.0) * 0.05;
  return smoothstep(${(SEA_RADIUS - 0.38).toFixed(2)}, ${(SEA_RADIUS - 0.28).toFixed(2)}, edge) * 0.8;
}

float rippleFoam(vec2 place) {
  float foam = 0.0;
  for (int i = 0; i < RIPPLES; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.z < 0.0) continue;
    float away = length(place - ripple.xy);
    float front = ripple.z * ripple.w;
    float outer = 1.0 - smoothstep(0.06, 0.14, abs(away - front));
    float inner = (1.0 - smoothstep(0.04, 0.10, abs(away - front * 0.6))) * 0.7;
    foam = max(foam, max(outer, inner) * (1.0 - ripple.z));
  }
  return foam;
}
`;

const PAINT_GLSL = /* glsl */ `
vec4 here = fieldAt(vPlace);
float shore = here.r;
float radius = length(vPlace);
float angle = atan(vPlace.x, vPlace.y);
float slow = noise(vPlace * 0.42 + vec2(uTime * 0.10, -uTime * 0.06));
float middle = noise(vPlace * 1.05 + vec2(-uTime * 0.16, uTime * 0.12));
float quick = noise(vPlace * 2.2 + vec2(uTime * 0.2, uTime * 0.1));

float swell = slow * 0.62 + middle * 0.38;
vec3 water = mix(uDeep, uMiddle, smoothstep(0.44, 0.47, swell) * 0.75 + smoothstep(0.60, 0.63, swell) * 0.45);
float near = shore + (middle - 0.5) * 0.7;
water = mix(water, mix(uMiddle, uShallow, 0.55), smoothstep(-2.3, -2.2, near) * 0.75);
water = mix(water, uShallow, smoothstep(-1.25, -1.17, near));

// Los destellos largos de mar adentro
float glint = noise(vPlace * vec2(0.9, 3.6) + vec2(uTime * 0.45, uTime * 0.1));
float foam = smoothstep(0.90, 0.93, glint) * step(0.5, slow) * 0.32 * (1.0 - smoothstep(-2.6, -2.0, shore));
foam = max(foam, shoreFoam(shore, angle, quick));
foam = max(foam, waveFoam(shore, middle, quick));
foam = max(foam, rimFoam(radius, angle, quick));
foam = max(foam, rippleFoam(vPlace));
diffuseColor.rgb = mix(water, uFoam, foam * 0.92);
`;

export class Sea implements Surroundings {
  readonly object: Mesh;
  private readonly colors: Record<SeaColor, { value: Color }> = {
    uDeep: { value: new Color() },
    uMiddle: { value: new Color() },
    uShallow: { value: new Color() },
    uFoam: { value: new Color() },
  };
  private readonly ripples = new Ripples();
  private moment = 0;
  private isGolden = false;

  constructor(uniforms: WorldUniforms) {
    const material = new MeshLambertMaterial();
    patchShader(material, {
      name: "rumbo-sea",
      uniforms: { ...uniforms, ...this.colors, uRipples: this.ripples.uniform },
      vertex: { common: "varying vec2 vPlace;", begin_vertex: "vPlace = position.xz;" },
      fragment: {
        common: [FIELD_GLSL, RIPPLES_GLSL, colorDeclarations(COLOR_NAMES), "varying vec2 vPlace;", FOAM_GLSL].join("\n"),
        color_fragment: PAINT_GLSL,
        emissivemap_fragment: "totalEmissiveRadiance += (LAMP * here.b * 0.55 + uFoam * foam * 0.10) * uNight;",
      },
    });
    this.object = new Mesh(new CircleGeometry(SEA_RADIUS, 96).rotateX(-Math.PI / 2), material);
    this.object.receiveShadow = true;
  }

  ripple(at: Point, reach: number): void {
    this.ripples.open(at, reach);
  }

  step({ dt }: Tick): void {
    this.ripples.step(dt);
  }

  light(moment: number): void {
    this.moment = moment;
    for (const name of COLOR_NAMES) {
      if (this.isGolden) this.colors[name].value.set(GOLDEN[name]);
      else colorAt(COLORS[name], moment, this.colors[name].value);
    }
  }

  /** Acá las estrellas son las de la página, y se van solas con el cielo. */
  shade(): void {}

  gild(isGolden: boolean): void {
    if (isGolden === this.isGolden) return;
    this.isGolden = isGolden;
    this.light(this.moment);
  }
}
