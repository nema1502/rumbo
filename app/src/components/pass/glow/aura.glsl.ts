// La luz alrededor de la credencial. Es la brújula de Rumbo, y se arma con lo que la persona hizo: el cielo de la hora en que llegó,
// el aro del color del evento, las luces, la aguja y la rosa de oro. Todo es plano y de borde limpio, como la isla, y todo mira a la
// misma lámpara: cada cara se aclara o se oscurece según cómo se incline el celular.
import { LIGHT } from "./light.glsl.ts";

export const AURA = `${LIGHT}
uniform vec3 uRest, uSky[5], uAccent[3], uGold[3], uPoint[2], uTail[2];
uniform vec2 uRoom;
uniform float uNeedle, uFront;

void main() {
  vec2 p = here();
  light(p);
  float unit = uHalf.x / 150., d = edge(p) / unit, r = max(length(p), 1.);
  vec2 u = p / r, sun = normalize(uLight);

  // Entró: el cielo de esa hora, en aros
  float on = step(.001, lit[0]);
  vec3 c = mix(uRest, uSky[0], on);
  float lean = edge(p - uLight * 14. * unit) / unit;
  float reach[4] = float[](150., 92., 52., 18.);
  for (int i = 0; i < 4; i++) c = mix(c, uSky[i + 1], on * cover((lean - reach[i] * lit[0]) * unit));

  // Hizo los dos lados: la rosa de los vientos, de oro. Sus puntas salen del aro y llegan hasta donde da la pantalla
  float n = 32., s = atan(p.x, -p.y) / TAU * n + .5, i = floor(s), k = fract(s) * 2. - 1.;
  float a = i / n * TAU, face = dot(vec2(cos(a), sin(a)) * sign(k), sun);
  float beam = clamp((.5 - abs(k)) * r * TAU / n * uDensity * .5 + .5, 0., 1.);
  c = mix(c, mix(uGold[0], vec3(1.), .35), .3 * clamp(lit[4], 0., 1.) * beam * smoothstep(640., 180., r / unit));
  // Hasta dónde llega el aro en esta dirección: el costado recto o, en la esquina, su curva
  vec2 base = uHalf + 25. * unit, toward = abs(u) + 1e-4, knee = uHalf - uRound;
  float rim = min(base.x / toward.x, base.y / toward.y), turned = dot(toward, knee), bend = uRound + 25. * unit;
  if (toward.x * rim > knee.x && toward.y * rim > knee.y) rim = turned + sqrt(max(turned * turned - dot(knee, knee) + bend * bend, 0.));
  float m = mod(i, 8.), tall = m < .5 ? 1.12 : abs(m - 4.) < .5 ? .92 : mod(m, 2.) < .5 ? .66 : .4;
  float f = 1. - abs(k) - (r - rim) / max(tall * dot(abs(u), uRoom) * lit[4], 1e-3);
  c = mix(c, facet(uGold[2], uGold[1], uGold[0], face), step(.001, lit[4]) * clamp(f / fwidth(f) + .5, 0., 1.));

  // Votó: la aguja, que asoma por dos esquinas
  vec2 along = vec2(sin(uNeedle), -cos(uNeedle));
  float up = dot(p, along) / unit, side = dot(p, vec2(-along.y, along.x)) / unit;
  float body = 132. * (1. - abs(up) / max(412. * lit[3], 1.)) - abs(side);
  float lamp = dot(vec2(-along.y, along.x) * sign(side), sun);
  vec3 needle = up > 0. ? mix(uPoint[1], uPoint[0], smoothstep(-.5, .4, lamp)) : mix(uTail[1], uTail[0], smoothstep(-.5, .4, lamp));
  c = mix(c, needle, step(.001, lit[3]) * cover(-body * .96 * unit));

  // Retiró lo suyo: el aro, del color del evento, con su canto de afuera y el de adentro
  float hoop = 17.5 * mix(.4, 1., lit[1]), thick = 8., ring = step(.001, lit[1]);
  float shine = dot(u, sun), outward = sign(d - hoop);
  c = mix(c, vec3(.03, .06, .12), .16 * ring * cover((abs(edge(p + uLight * 9. * unit) / unit - hoop) - thick) * unit));
  c = mix(c, facet(uAccent[0], uAccent[1], uAccent[2], shine * outward), ring * cover((abs(d - hoop) - thick) * unit));

  // Las luces del marco. Suben desde abajo por los dos lados, tantas como lo que hizo
  float turn = uRound / unit + 17.5;
  vec2 straight = (uHalf - uRound) / unit, b = abs(p) / unit, z = b - straight;
  float quarter = straight.x + straight.y + turn * TAU * .25;
  float walk = z.x < 0. ? b.x : z.y < 0. ? quarter - b.y : straight.x + atan(z.x, z.y) * turn;
  float gap = quarter / floor(quarter / 29.), bulb = (fract(walk / gap) - .5) * gap;
  float climbed = (p.y > 0. ? walk : 2. * quarter - walk) / (2. * quarter);
  float hung = step(climbed, lit[2]) * step(.001, lit[2]);
  float at = length(vec2(bulb, d - 17.5));
  float near = .8 + .45 * smoothstep(-.2, 1., shine);
  c = mix(c, uGold[0], hung * .32 * cover((at - 12.5 * near) * unit));
  c = mix(c, uGold[1], hung * .8 * cover((at - 7.4 * near) * unit));
  c = mix(c, vec3(1., .98, .9), hung * cover((at - 4.3) * unit));

  // La sombra de la credencial, cortada, del lado contrario a la luz; y el frente de la ola que la prende
  c = mix(c, vec3(.03, .06, .12), .22 * cover(edge(p + uLight * 15. * unit)));
  c = mix(c, vec3(1., .97, .9), uFront * cover(abs(length(p) - uWave) - (3. + 9. * uFront) * unit));
  color = vec4(c, 1.);
}`;
