// El arte de la credencial: el color del evento con el dial de la brújula grabado, la isla, el número de llegada estampado en oro y
// el brillo de cromo que corre por todo. Lo que se lee va arriba, en la página. Cada acabado cambia el fondo y los metales: la negra
// es laca, y el cromo aparece solo donde le pega la luz. Del otro lado no hay isla ni número: está la brújula, y se la ve al darla
// vuelta.
import { LIGHT } from "./light.glsl.ts";

export const ART = `${LIGHT}
uniform vec3 uStampInk[3], uDeep;
uniform vec4 uIsle, uDigits;
uniform vec2 uTilt;
// El medio (layout.ts): a qué altura está, el radio del disco y desde dónde hay aros. Y las cifras: lo que miden de alto y su margen
uniform vec3 uMiddle;
uniform vec2 uCast;
// Lo que espeja el número, de arriba hacia abajo, y a qué altura va cada tono
uniform vec3 uMirror[9];
uniform float uMirrorAt[9];
uniform float uStamp, uOrbit, uBack;
uniform sampler2D uIsland, uNumber;

vec4 isleAt(vec2 p) {
  vec2 at = (p - uIsle.xy) / uIsle.zw;
  return uBack > .5 || at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1. ? vec4(0.) : texture(uIsland, at);
}

vec3 mirrorAt(float t) {
  vec3 c = uMirror[0];
  for (int i = 1; i < 9; i++) c = mix(c, uMirror[i], clamp((t - uMirrorAt[i - 1]) / max(uMirrorAt[i] - uMirrorAt[i - 1], .001), 0., 1.));
  return c;
}

void main() {
  vec2 p = here();
  light(p);
  float unit = uHalf.x / 150., d = edge(p) / unit, gold = clamp(lit[4], 0., 1.);
  float earned = clamp(lit[0], 0., 1.) * (.42 + .2 * lit[1] + .14 * lit[2] + .14 * lit[3] + .16 * lit[4]);
  vec2 sun = normalize(uLight), q = p / unit - vec2(0., uBack > .5 ? 0. : uMiddle.x), lamp = lampAt(p);
  float r = max(length(q), 1.), turns = atan(q.x, -q.y) / TAU, gleam = gleamAt(p);

  // El fondo: aros planos del color del evento, más claros cerca del número. En órbita se hunde en el espacio, con sus estrellas
  float wide = 38., from = uMiddle.z, band = floor((r - from) / wide), inBand = fract((r - from) / wide) * wide;
  vec3 near = mix(uAccent[1], uAccent[2], .34), dark = mix(uAccent[0], uDeep, uOrbit);
  vec3 c = band < 1. ? near : band < 2. ? uAccent[1] : band < 4. ? mix(uAccent[1], dark, mix(.5, .72, uOrbit)) : dark;
  vec2 sky = q / 17., spot = fract(sky) - .5;
  float seed = chance(floor(sky));
  c += uOrbit * step(2., band) * step(.62, seed) * .7 * cover((length(spot + (seed - .8) * 1.4) * 17. - (seed - .5) * 2.6) * unit);

  // El cromo: cada casilla del dial está rayada en un ángulo apenas distinto, y prende cuando la luz le da de frente. Por eso al
  // inclinar el celular los colores saltan de casilla en casilla, como en un disco
  vec2 h = uLight * 1.15 - p / (560. * unit);
  float cell = floor(turns * 72. + .5 * mod(band, 2.));
  float grain = fract(sin(cell * 12.9898 + band * 78.233) * 43758.5453) - .5;
  float spin = turns * TAU - atan(h.x, -h.y) + grain * .62;
  float glow = min(1., .1 + exp(-pow(sin(spin) * 2., 2.)) + .8 * exp(-pow(cos(spin) * 3.1, 2.)));
  vec3 holo = rainbow(r / 250. + length(h) * 1.9 + band * .14 + grain * .24) * (.8 + .2 * cos(r * 2.1));
  float seam = abs(fract(turns * 72. + .5 * mod(band, 2.) + .5) - .5) / 72. * TAU * r;
  // Lo que rodea al número, o al medio de la brújula cuando está del otro lado
  float disc = r - uMiddle.y;
  // En la negra, el cromo se calla donde se escribe: las letras van limpias sobre lo negro
  float quiet = BLACK && uBack < .5 ? mix(.2, 1., smoothstep(-200., -168., p.y / unit)) : 1.;
  if (BLACK) {
    // Laca negra. Atrás del número hay un eclipse: la corona es del color de la hora, y arde del lado de la lámpara
    vec2 spill = uLight * 1.05 - p / (270. * unit);
    float hot = exp(-dot(spill, spill) * 1.5), toSun = max(dot(q / r, sun), 0.);
    float streak = .75 + .25 * sin(turns * TAU * 24. + 2. * sin(turns * TAU * 7.));
    c = vec3(.012, .012, .016) + aglow(.6) * .05 * smoothstep(260., 60., r);
    // Unas casillas prenden mucho y sus vecinas nada: por eso se ve negra, y no gris
    c = mix(c, holo * 1.08, quiet * clamp(earned * (glow - .1) * (.05 + 1.05 * hot) * (.25 + 1.3 * chance(vec2(cell, band + 3.))), 0., .95));
    c = mix(c, vec3(0.), .4 * cover((seam - .3) * unit));
    // Escamas sueltas en la laca: cada una prende en su ángulo
    vec2 grid = p / unit / 8., id = floor(grid);
    float one = chance(id), two = chance(id + 7.3);
    float flash = pow(max(0., cos(one * 18. + dot(uLight, vec2(4.8, 6.2)) + two * 6.)), 22.);
    c += quiet * earned * flash * mix(vec3(1.), rainbow(one + two), .7) * cover((length(fract(grid) - .5 - (vec2(one, two) - .5) * .7) * 8. - .7) * unit);
    c = mix(c, vec3(.004), .92 * cover(disc * unit));
    c += clamp(lit[0], 0., 1.) * step(0., disc) * aglow(.84) * (.2 + .75 * toSun * toSun) * streak * exp(-disc / (8. + 26. * toSun * toSun));
    c += clamp(lit[0], 0., 1.) * aglow(.98) * exp(-abs(disc) / 1.1) * (.45 + .55 * toSun);
    c += clamp(lit[0], 0., 1.) * vec3(1., .98, .92) * exp(-length(q - sun * uMiddle.y) / 7.) * 1.3;
  } else if (CHROME) {
    vec3 disk = rainbow(r / 170. + length(h) * 1.6);
    c = mix(vec3(.93, .94, .985), pearlAt(q), .34);
    c = mix(c, disk * .45 + .58, clamp(earned * .75 * exp(-pow(sin(turns * TAU - atan(h.x, -h.y)) * 2.3, 2.)), 0., .85));
    c = mix(c, vec3(1.), .5 * smoothstep(100., 0., r)) * (.97 + .03 * cos(r * 2.1));
  } else {
    c = mix(c, c * .3 + holo * .92, clamp(earned * glow * .95, 0., .9));
    c = mix(c, uAccent[0], .16 * cover((seam - .35) * unit));
  }

  // El grabado: las marcas de la brújula
  float major = step(abs(fract(turns * 12. + .5) - .5), .02), mark = abs(fract(turns * 72. + .5) - .5) / 72. * TAU * r;
  vec3 etched = BLACK ? goldAt(.35, gleam) : CHROME ? vec3(.55, .6, .78) : mix(uAccent[2], uGold[0], gold);
  float cut = cover((mark - mix(.5, 1., major)) * unit) * cover((abs(inBand - 34.) - mix(2., 4., major)) * unit);
  if (BLACK) cut = quiet * max(cut, .55 * cover((abs(inBand - .6) - .4) * unit)) * step(0., disc);
  c = mix(c, etched, .65 * cut);

  // Del otro lado, la rosa de la marca: ocho puntas de lados rectos, como en un mapa. Los cuatro rumbos grandes van adelante
  if (uBack > .5) {
    float s = turns * 8. + .5, i = floor(s), k = fract(s) * 2. - 1., a = i / 8. * TAU, off = k * TAU / 16.;
    vec2 point = mod(i, 2.) < .5 ? vec2(124., 27.) : vec2(78., 21.);
    float f = point.y * (1. - r * cos(off) / point.x) - r * abs(sin(off)), lamplit = dot(vec2(cos(a), sin(a)) * sign(k), sun);
    vec3 star = BLACK ? goldAt(lamplit, gleam) : CHROME ? silverAt(lamplit, gleam, q) : facet(uGold[2], uGold[1], uGold[0], lamplit);
    c = mix(c, star, cover(-f * unit));
  }

  // El canto: un filo que agarra la luz y, si hizo los dos lados, un bisel de oro
  vec2 e = vec2(edge(p + vec2(1., 0.)) - edge(p - vec2(1., 0.)), edge(p + vec2(0., 1.)) - edge(p - vec2(0., 1.)));
  float rim = dot(normalize(e + 1e-5), sun), lip = mix(1.6, BLACK ? 4.4 : 6., gold), turned = rim * sign(d + lip * .5);
  vec3 bevel = mix(mix(uAccent[2], vec3(1.), .3 + .3 * rim), facet(uGold[2], uGold[1], uGold[0], turned), gold);
  if (BLACK) {
    // La laca espeja las lámparas del marco, y el filo las muerde
    float close = lamp.y * exp(-lamp.x / 11.);
    c += uGold[1] * (.5 * close + .1 * lamp.y * exp(d / 8.));
    bevel = goldAt(turned, gleam * .8 + 1.4 * close);
  } else if (CHROME) bevel = silverAt(turned, gleam, q);
  c = mix(c, bevel, mix(.75, 1., gold) * cover((-d - lip) * unit));

  // La isla, con su sombra cortada. Se corre apenas con la inclinación: por eso parece estar más cerca que el fondo
  vec2 drop = (-uLight * 9. + vec2(1., 3.)) * unit, lift = uTilt * 5. * unit;
  c *= 1. - (BLACK ? .6 : CHROME ? .2 : .3) * isleAt(p - drop * 1.3 - lift).a;
  float inside = cover(d * unit);
  vec4 isle = isleAt(p - lift);
  // En la negra espera a oscuras, y se prende cuando le llega la ola
  if (BLACK) isle.rgb *= mix(.1, 1., clamp(lit[0], 0., 1.));
  vec4 o = vec4(c * inside, inside);
  o = mix(o, vec4(isle.rgb / max(isle.a, .001), 1.), isle.a);

  // El barniz: una mancha de luz ancha. En la laca se refleja una ventana, de borde cortado
  if (BLACK) {
    float across = dot(p, vec2(.876, .482)) / unit + dot(uLight, vec2(170., 90.));
    float window = smoothstep(-52., -51., across) * smoothstep(34., 33., across) + smoothstep(46., 47., across) * smoothstep(60., 59., across);
    o.rgb += (o.a - o.rgb) * .05 * window * smoothstep(240., -260., p.y / unit);
  } else o.rgb += (o.a - o.rgb) * exp(-dot(h, h) * 5.) * (.08 + .16 * earned);

  // El número de llegada, estampado en oro, con dos destellos cortados que lo cruzan
  vec2 at = (p - uDigits.xy) / uDigits.zw;
  float s = texture(uNumber, at).a, deep = (s - .5) * 16.;
  vec2 slope = vec2(dFdx(s), -dFdy(s)), by = 1.5 * unit / uDigits.zw;
  if (at.x > 0. && at.y > 0. && at.x < 1. && at.y < 1.) {
    // Hacia dónde mira el bisel. Donde hay espejo se mide de más lejos: si no, las curvas salen con dientes
    if (BLACK || CHROME) slope = vec2(texture(uNumber, at + vec2(by.x, 0.)).a - texture(uNumber, at - vec2(by.x, 0.)).a, texture(uNumber, at + vec2(0., by.y)).a - texture(uNumber, at - vec2(0., by.y)).a);
    float face = dot(normalize(slope + 1e-5), -sun);
    float sweep = dot(p, vec2(.8, .6)) / unit + dot(uLight, vec2(150., 120.));
    float glint = max(cover(abs(mod(sweep, 74.) - 30.) - 7.), cover(abs(mod(sweep, 74.) - 44.) - 2.2));
    vec3 metal = mix(uStampInk[1], uStampInk[0], glint);
    // En la negra y en la de cromo el metal es un espejo, con su horizonte: los destellos lo cruzan arriba, donde está el cielo
    if (BLACK || CHROME) {
      float tall = clamp((at.y * uCast.x - uCast.y) / (uCast.x - 2. * uCast.y), 0., 1.);
      metal = mix(mirrorAt(tall), uMirror[0], glint * mix(.55, .06, smoothstep(.5, .55, tall)));
    }
    // El canto que no mira a la lámpara, en la negra, agarra la luz de la hora
    vec3 away = BLACK ? aglow(.8) * .85 : uStampInk[2];
    metal = mix(metal, facet(away, uStampInk[1], mix(uStampInk[0], vec3(1.), .5), face), 1. - smoothstep(1.3, 1.9, deep));
    if (CHROME) metal = mix(uStampInk[2], metal, smoothstep(.7, 1.3, deep));
    float under = (texture(uNumber, at - drop * .55 / uDigits.zw).a - .5) * 16., shown = clamp((2.2 - uStamp) * 1.6, 0., 1.);
    if (!BLACK) o.rgb = mix(o.rgb, (CHROME ? vec3(.55, .6, .78) : uAccent[0] * .45) * o.a, .75 * shown * cover(-under));
    o.rgb = mix(o.rgb, metal, shown * cover(-deep));
  }
  // Todo prende a su paso
  if (BLACK || CHROME) o.rgb += o.a * waveAt(p);
  if (BLACK) o.rgb = max(smoothed(o.rgb), 0.) * step(.001, o.a);
  color = o;
}`;
