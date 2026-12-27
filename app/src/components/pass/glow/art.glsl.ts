// El arte de la credencial: el color del evento con el dial de la brújula grabado, la isla, el número de llegada estampado en oro y
// el brillo de cromo que corre por todo. Lo que se lee va arriba, en la página.
import { LIGHT } from "./light.glsl.ts";

export const ART = `${LIGHT}
uniform vec3 uAccent[3], uGold[3], uStampInk[3], uDeep;
uniform vec4 uIsle, uDigits;
uniform vec2 uTilt;
uniform float uStamp, uOrbit;
uniform sampler2D uIsland, uNumber;

vec4 isleAt(vec2 p) {
  vec2 at = (p - uIsle.xy) / uIsle.zw;
  return at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1. ? vec4(0.) : texture(uIsland, at);
}

void main() {
  vec2 p = here();
  light(p);
  float unit = uHalf.x / 150., d = edge(p) / unit, gold = clamp(lit[4], 0., 1.);
  float earned = clamp(lit[0], 0., 1.) * (.42 + .2 * lit[1] + .14 * lit[2] + .14 * lit[3] + .16 * lit[4]);
  vec2 sun = normalize(uLight), q = p / unit - vec2(0., -47.);
  float r = max(length(q), 1.), turns = atan(q.x, -q.y) / TAU;

  // El fondo: aros planos del color del evento, más claros cerca del número. En órbita se hunde en el espacio, con sus estrellas
  float wide = 38., from = 118., band = floor((r - from) / wide), inBand = fract((r - from) / wide) * wide;
  vec3 near = mix(uAccent[1], uAccent[2], .34), dark = mix(uAccent[0], uDeep, uOrbit);
  vec3 c = band < 1. ? near : band < 2. ? uAccent[1] : band < 4. ? mix(uAccent[1], dark, mix(.5, .72, uOrbit)) : dark;
  vec2 sky = q / 17., spot = fract(sky) - .5;
  float seed = fract(sin(dot(floor(sky), vec2(127.1, 311.7))) * 43758.5453);
  c += uOrbit * step(2., band) * step(.62, seed) * .7 * cover((length(spot + (seed - .8) * 1.4) * 17. - (seed - .5) * 2.6) * unit);

  // El cromo: cada casilla del dial está rayada en un ángulo apenas distinto, y prende cuando la luz le da de frente. Por eso al
  // inclinar el celular los colores saltan de casilla en casilla, como en un disco
  vec2 h = uLight * 1.15 - p / (560. * unit);
  float cell = floor(turns * 72. + .5 * mod(band, 2.));
  float grain = fract(sin(cell * 12.9898 + band * 78.233) * 43758.5453) - .5;
  float spin = turns * TAU - atan(h.x, -h.y) + grain * .62;
  float glow = min(1., .1 + exp(-pow(sin(spin) * 2., 2.)) + .8 * exp(-pow(cos(spin) * 3.1, 2.)));
  vec3 holo = rainbow(r / 250. + length(h) * 1.9 + band * .14 + grain * .24) * (.8 + .2 * cos(r * 2.1));
  c = mix(c, c * .3 + holo * .92, clamp(earned * glow * .95, 0., .9));

  // El grabado: las rayas entre casillas y las marcas de la brújula
  float seam = abs(fract(turns * 72. + .5 * mod(band, 2.) + .5) - .5) / 72. * TAU * r;
  c = mix(c, uAccent[0], .16 * cover((seam - .35) * unit));
  float major = step(abs(fract(turns * 12. + .5) - .5), .02), mark = abs(fract(turns * 72. + .5) - .5) / 72. * TAU * r;
  c = mix(c, mix(uAccent[2], uGold[0], gold), .65 * cover((mark - mix(.5, 1., major)) * unit) * cover((abs(inBand - 34.) - mix(2., 4., major)) * unit));

  // El canto: un filo que agarra la luz y, si hizo los dos lados, un bisel de oro
  vec2 e = vec2(edge(p + vec2(1., 0.)) - edge(p - vec2(1., 0.)), edge(p + vec2(0., 1.)) - edge(p - vec2(0., 1.)));
  float rim = dot(normalize(e + 1e-5), sun), lip = mix(1.6, 6., gold);
  vec3 bevel = mix(mix(uAccent[2], vec3(1.), .3 + .3 * rim), facet(uGold[2], uGold[1], uGold[0], rim * sign(d + lip * .5)), gold);
  c = mix(c, bevel, mix(.75, 1., gold) * cover((-d - lip) * unit));

  // La isla, con su sombra cortada. Se corre apenas con la inclinación: por eso parece estar más cerca que el fondo
  vec2 drop = (-uLight * 9. + vec2(1., 3.)) * unit, lift = uTilt * 5. * unit;
  c *= 1. - .3 * isleAt(p - drop * 1.3 - lift).a;
  float inside = cover(d * unit);
  vec4 isle = isleAt(p - lift), o = vec4(c * inside, inside);
  o = mix(o, vec4(isle.rgb / max(isle.a, .001), 1.), isle.a);

  // El barniz: una mancha de luz ancha
  o.rgb += (o.a - o.rgb) * exp(-dot(h, h) * 5.) * (.08 + .16 * earned);

  // El número de llegada, estampado en oro, con dos destellos cortados que lo cruzan
  vec2 at = (p - uDigits.xy) / uDigits.zw;
  float s = texture(uNumber, at).a, deep = (s - .5) * 16.;
  float face = dot(normalize(vec2(dFdx(s), -dFdy(s)) + 1e-5), -sun);
  if (at.x > 0. && at.y > 0. && at.x < 1. && at.y < 1.) {
    float sweep = dot(p, vec2(.8, .6)) / unit + dot(uLight, vec2(150., 120.));
    float glint = max(cover(abs(mod(sweep, 74.) - 30.) - 7.), cover(abs(mod(sweep, 74.) - 44.) - 2.2));
    vec3 metal = mix(uStampInk[1], uStampInk[0], glint);
    metal = mix(metal, facet(uStampInk[2], uStampInk[1], mix(uStampInk[0], vec3(1.), .5), face), 1. - smoothstep(1.3, 1.9, deep));
    float under = (texture(uNumber, at - drop * .55 / uDigits.zw).a - .5) * 16., shown = clamp((2.2 - uStamp) * 1.6, 0., 1.);
    o.rgb = mix(o.rgb, uAccent[0] * .45 * o.a, .75 * shown * cover(-under));
    o.rgb = mix(o.rgb, metal, shown * cover(-deep));
  }
  color = o;
}`;
