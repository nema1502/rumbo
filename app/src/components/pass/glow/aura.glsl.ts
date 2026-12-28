// La luz alrededor de la credencial. Es la brújula de Rumbo, y se arma con lo que la persona hizo: el cielo de la hora en que llegó,
// el aro del color del evento, las luces, la aguja y la rosa de oro. La forma es una sola, y todo mira a la misma lámpara: cada cara
// se aclara o se oscurece según cómo se incline el celular. Lo que cambia con el acabado es de qué está hecha cada cosa: plana y de
// borde limpio, como la isla, en la del color del evento; obsidiana y oro a contraluz en la negra; nácar y plata en la de cromo.
import { LIGHT } from "./light.glsl.ts";

export const AURA = `${LIGHT}
uniform vec3 uRest, uPoint[2], uTail[2];
uniform vec2 uRoom;
// En la imagen y en el video, a cuánto del borde el resplandor ya es negro. En la pantalla no hace falta
uniform float uVeil;
// Cuánto se le ve de frente: dando la vuelta, su sombra se angosta con ella
uniform float uNeedle, uFacing;

void main() {
  vec2 p = here();
  light(p);
  float unit = uHalf.x / 150., d = edge(p) / unit, r = max(length(p), 1.);
  vec2 u = p / r, sun = normalize(uLight), lamp = lampAt(p);
  float gleam = gleamAt(p);
  // Cuánto de la luz de las lámparas llega hasta acá: en la negra, lo que tienen cerca se ve por ellas
  float pool = lamp.y * (.7 * exp(-lamp.x / 7.) + .3 * exp(-abs(d - 17.5) / 13.));

  // Entró: el cielo de esa hora, en aros. En la negra es lo único que hay atrás, y sale de atrás de la credencial
  float on = step(.001, lit[0]);
  vec3 c = mix(uRest, uSky[0], on);
  float lean = edge(p - uLight * 14. * unit) / unit, far = max(lean - 14., 0.);
  float halo = lit[0] * (.8 * exp(-far / 36.) + .28 * exp(-far / 115.));
  vec2 free = min(p + uAt, uSize - p - uAt);
  float veil = uVeil > 0. ? smoothstep(0., uVeil, free.x) * smoothstep(0., uVeil, free.y) : 1.;
  halo *= veil;
  if (BLACK) c = mix(uRest, aglow(halo), on);
  else {
    float rings[4] = float[](150., 92., 52., 18.);
    for (int i = 0; i < 4; i++) c = mix(c, uSky[i + 1], on * cover((lean - rings[i] * lit[0]) * unit));
    if (CHROME) c = mix(c, c * .74 + pearlAt(p / unit * .8) * .28, .42 * on);
  }

  // Hizo los dos lados: la rosa de los vientos, de oro. Sus puntas salen del aro y llegan hasta donde da la pantalla
  float n = 32., s = atan(p.x, -p.y) / TAU * n + .5, i = floor(s), k = fract(s) * 2. - 1.;
  float a = i / n * TAU, face = dot(vec2(cos(a), sin(a)) * sign(k), sun);
  float beam = clamp((.5 - abs(k)) * r * TAU / n * uDensity * .5 + .5, 0., 1.);
  vec3 ray = BLACK ? aglow(halo * 1.5 + .03 * veil) : mix(uGold[0], vec3(1.), .35);
  c = mix(c, ray, (BLACK ? .6 : .3) * clamp(lit[4], 0., 1.) * beam * smoothstep(640., 180., r / unit));
  // Hasta dónde llega el aro en esta dirección: el costado recto o, en la esquina, su curva
  vec2 base = uHalf + 25. * unit, toward = abs(u) + 1e-4, knee = uHalf - uRound;
  float rim = min(base.x / toward.x, base.y / toward.y), turned = dot(toward, knee), bend = uRound + 25. * unit;
  if (toward.x * rim > knee.x && toward.y * rim > knee.y) rim = turned + sqrt(max(turned * turned - dot(knee, knee) + bend * bend, 0.));
  float m = mod(i, 8.), tall = m < .5 ? 1.12 : abs(m - 4.) < .5 ? .92 : mod(m, 2.) < .5 ? .66 : .4;
  float reach = tall * dot(abs(u), uRoom);
  if (uVeil > 0.) {
    // En la imagen entran enteras, también las que van en diagonal
    vec2 room = (min(uAt, uSize - uAt) - 6.) / toward;
    reach = min(reach, min(room.x, room.y) - rim);
  }
  float f = 1. - abs(k) - (r - rim) / max(reach * lit[4], 1e-3), crisp = fwidth(f);
  vec3 blade = facet(uGold[2], uGold[1], uGold[0], face);
  if (BLACK) {
    // Los ocho rumbos son de oro. Los demás, de obsidiana: a contraluz se les ve el filo, del color de la hora
    vec3 gold = goldAt(face, gleam * .75 + pool * .7);
    vec3 stone = mix(vec3(.012), vec3(.085, .08, .095), smoothstep(0., 1., face)) + aglow(.75) * .3 * smoothstep(.35, 1., gleam) * smoothstep(-.1, .8, face);
    stone += aglow(.9) * (1. - smoothstep(0., 1.6 * unit * uDensity, f / crisp)) * (.35 + .65 * smoothstep(-.7, .6, face)) + uGold[1] * pool * .8 * smoothstep(-.5, .7, face);
    blade = mix(stone, gold, step(abs(mod(m, 4.)), .5));
    blade += uGold[0] * .3 * (.25 + gleam) * cover(abs(k) * r * TAU / n * .5 - .4 * unit);
  } else if (CHROME) blade = silverAt(face, gleam * .7, p / unit);
  c = mix(c, blade, step(.001, lit[4]) * clamp(f / crisp + .5, 0., 1.));

  // Votó: la aguja, que asoma por dos esquinas
  vec2 along = vec2(sin(uNeedle), -cos(uNeedle));
  float up = dot(p, along) / unit, side = dot(p, vec2(-along.y, along.x)) / unit;
  float body = 132. * (1. - abs(up) / max(412. * lit[3], 1.)) - abs(side);
  float facing = smoothstep(-.5, .4, dot(vec2(-along.y, along.x) * sign(side), sun));
  vec3 needle = up > 0. ? mix(uPoint[1], uPoint[0], facing) : mix(uTail[1], uTail[0], facing);
  if (BLACK) needle = needle * mix(.35, 1.1, facing) + uGold[1] * pool * .4;
  c = mix(c, needle, step(.001, lit[3]) * cover(-body * .96 * unit));

  // Retiró lo suyo: el aro, del color del evento, con su canto de afuera y el de adentro
  float hoop = 17.5 * mix(.4, 1., lit[1]), thick = 8., ring = step(.001, lit[1]);
  float shine = dot(u, sun), outward = sign(d - hoop), tube = clamp((d - hoop) / thick, -1., 1.);
  c = mix(c, BLACK ? vec3(.008) : vec3(.03, .06, .12), (BLACK ? .7 : .16) * ring * cover((abs(edge(p + uLight * 9. * unit) / unit - hoop) - thick) * unit));
  vec3 band = facet(uAccent[0], uAccent[1], uAccent[2], shine * outward);
  if (BLACK) {
    // Laca: se ve el color del evento solo alrededor de cada lámpara, y un hilo de luz a lo largo
    float along = pow(max(dot(vec3(u * tube, sqrt(1. - tube * tube)), normalize(vec3(sun, .8))), 0.), 14.);
    band = uAccent[0] * .05 + uAccent[1] * lamp.y * 1.2 * exp(-lamp.x / 4.4) + uAccent[2] * along * .3;
    band = mix(band, goldAt(shine * outward, gleam + pool * .6), cover((thick - 1.1 - abs(d - hoop)) * unit));
  } else if (CHROME) {
    // Un caño pulido: arriba refleja el cielo, abajo el piso, y en el medio tiene la raya del horizonte
    float turnedUp = tube * smoothstep(-.7, .7, shine) * 2. - tube;
    band = mix(vec3(.30, .34, .52), vec3(.66, .71, .88), smoothstep(-1., -.1, turnedUp));
    band = mix(band, vec3(.95, .97, 1.), smoothstep(.0, .12, turnedUp) * (1. - .55 * smoothstep(.3, 1., turnedUp)));
    band = mix(band, band * .5 + pearlAt(p / unit) * .55, .3);
  }
  c = mix(c, band, ring * cover((abs(d - hoop) - thick) * unit));

  // Las luces del marco
  float near = .8 + .45 * smoothstep(-.2, 1., shine);
  if (BLACK) {
    // Entre el aro y la credencial queda un hueco oscuro, y por ahí se cuela el resplandor
    c = mix(c, vec3(.012) + aglow(.72) * (.16 + .5 * exp(-abs(d - 1.) / 2.4)) * lit[0] + uGold[1] * pool * .3, cover((d - mix(0., 9.5, ring)) * unit));
    c += lamp.y * uGold[1] * (.62 * exp(-lamp.x / 4.4) + .13 * exp(-lamp.x / 14.));
  } else if (CHROME) {
    // Perlas, cada una engarzada en un aro fino: sobre lo claro, un halo parece una luz apagada
    c = mix(c, vec3(.23, .27, .41), lamp.y * cover((lamp.x - 5.7) * unit));
  } else {
    c = mix(c, uGold[0], lamp.y * .32 * cover((lamp.x - 12.5 * near) * unit));
    c = mix(c, uGold[1], lamp.y * .8 * cover((lamp.x - 7.4 * near) * unit));
  }
  c = mix(c, vec3(1., .98, .9), lamp.y * cover((lamp.x - 4.3) * unit));

  // La sombra de la credencial, cortada, del lado contrario a la luz; y el frente de la ola que la prende
  c = mix(c, vec3(.03, .06, .12), BLACK ? 0. : .22 * cover(edge(vec2(p.x / uFacing, p.y) + uLight * 15. * unit) * uFacing));
  if (BLACK || CHROME) c += waveAt(p);
  else c = mix(c, vec3(1., .97, .9), uFront * cover(abs(length(p) - uWave) - (3. + 9. * uFront) * unit));
  color = vec4(BLACK ? smoothed(c) : c, 1.);
}`;
