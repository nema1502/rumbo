// Lo que las dos pinturas de la credencial comparten: dónde está cada punto, qué luces lo alcanzan, cómo se corta un borde y de qué
// está hecho cada acabado (finish.ts). Las medidas van en px de CSS y se cuentan desde el centro de la credencial, con la y hacia
// abajo, como en la página.
export const LIGHT = `#version 300 es
precision highp float;
uniform vec2 uSize, uAt, uHalf, uLight;
uniform float uDensity, uRound;
uniform float uGlow[5];
uniform float uWave, uFront, uFinish;
uniform vec3 uSky[5], uAccent[3], uGold[3];
out vec4 color;
const float TAU = 6.2831853;
#define BLACK (uFinish < .5)
#define CHROME (uFinish > 1.5)

// El rectángulo redondeado de la credencial: a cuánto está su borde, negativo adentro
float edge(vec2 p) {
  vec2 q = abs(p) - uHalf + uRound;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uRound;
}
// Cuánto del punto queda adentro de un borde: así los cortes salen limpios
float cover(float d) { return clamp(.5 - d * uDensity, 0., 1.); }
vec2 here() { return vec2(gl_FragCoord.x, uSize.y * uDensity - gl_FragCoord.y) / uDensity - uAt; }

// Las cinco luces en este punto. Mientras pasa la ola que las prende, afuera de ella todavía están apagadas
float lit[5];
void light(vec2 p) {
  float seen = cover(length(p) - uWave);
  for (int i = 0; i < 5; i++) lit[i] = uGlow[i] * seen;
}
// Las luces del marco: a cuánto está la más cercana, en trescientosavos, y si está prendida. Suben desde abajo por los dos lados,
// tantas como lo que hizo
vec2 lampAt(vec2 p) {
  float unit = uHalf.x / 150., d = edge(p) / unit, turn = uRound / unit + 17.5;
  vec2 straight = (uHalf - uRound) / unit, b = abs(p) / unit, z = b - straight;
  float quarter = straight.x + straight.y + turn * TAU * .25;
  float walk = z.x < 0. ? b.x : z.y < 0. ? quarter - b.y : straight.x + atan(z.x, z.y) * turn;
  float gap = quarter / floor(quarter / 29.), bulb = (fract(walk / gap) - .5) * gap;
  // Cada una se prende entera: lo que cuenta es dónde está su centro, y no este punto
  float spot = (floor(walk / gap) + .5) * gap, climbed = (p.y > 0. ? spot : 2. * quarter - spot) / (2. * quarter);
  return vec2(length(vec2(bulb, d - 17.5)), step(climbed, lit[2]) * step(.001, lit[2]));
}

// Una cara de tres tonos, según cuánto mira a la lámpara
vec3 facet(vec3 dark, vec3 mid, vec3 bright, float face) { return mix(mix(dark, mid, smoothstep(-.7, .05, face)), bright, smoothstep(.15, .95, face)); }
// El arcoíris de Rumbo: los colores de la marca, en ronda
vec3 rainbow(float t) {
  vec3 c[6] = vec3[](vec3(1., .48, .27), vec3(.98, .8, .36), vec3(.3, .85, .73), vec3(.36, .68, .96), vec3(.65, .53, .96), vec3(.98, .55, .75));
  t = fract(t) * 6.;
  int i = int(t);
  float f = fract(t);
  return mix(c[i], c[(i + 1) % 6], f * f * (3. - 2. * f));
}
// El cielo de la hora como un resplandor sin escalones: 0 es lo de más lejos y 1 lo que toca la credencial
vec3 aglow(float t) {
  t = clamp(t, 0., 1.) * 4.;
  int i = int(min(t, 3.));
  return mix(uSky[i], uSky[i + 1], smoothstep(0., 1., t - float(i)));
}
// El frente de la ola que las prende, con su estela hacia adentro. Es luz: se suma a lo que hay, y nunca lo tapa. En la de
// cromo, que ya es clara, la estela es apenas un velo
vec3 waveAt(vec2 p) {
  float past = (uWave - length(p)) * 150. / uHalf.x;
  return uFront * (aglow(.9) * 2.2 * exp(-abs(past) / 9.) + aglow(.6) * (CHROME ? .22 : 1.) * step(0., past) * exp(-past / 70.));
}
float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// En lo oscuro una pantalla tiene pocos tonos y los resplandores salen en escalones: un grano que no se ve los borra
vec3 smoothed(vec3 c) { return c + (chance(gl_FragCoord.xy) - .5) * .006; }

// Por dónde cruza el brillo grande. Es uno solo para todo lo que es de metal, y se corre al inclinar el celular
float gleamAt(vec2 p) {
  float a = mod(dot(p, vec2(.8, .6)) * 150. / uHalf.x + dot(uLight, vec2(190., 150.)), 260.) - 130.;
  return exp(-a * a / 1500.) + .5 * exp(-(a - 62.) * (a - 62.) / 160.);
}
// El oro de la negra: casi se pierde donde no le llega la luz, y arde donde le da de lleno
vec3 goldAt(float face, float gleam) {
  vec3 c = mix(vec3(.05, .03, .012), vec3(.42, .27, .07), smoothstep(-.9, .5, face));
  c = mix(c, vec3(.97, .75, .29), smoothstep(.45, 1.15, face * .75 + gleam));
  return mix(c, vec3(1., .97, .85), smoothstep(1.05, 1.75, face * .7 + gleam));
}
// El nácar de la de cromo: colores pálidos que se corren uno adentro del otro, como en el interior de un caracol
vec3 pearlAt(vec2 q) {
  float t = dot(uLight, vec2(.9, .6));
  float flow = .5 * sin(q.x * .013 + 1.8 * sin(q.y * .010 + t)) + .5 * sin(q.y * .012 - 1.5 * sin(q.x * .012 - t * .7));
  return .5 + .5 * cos(TAU * (flow * .8 + t * .3 + length(q) * .0016 + vec3(0., .33, .67)));
}
vec3 silverAt(float face, float gleam, vec2 q) {
  vec3 c = mix(vec3(.33, .37, .52), vec3(.73, .77, .89), smoothstep(-.8, .35, face));
  c = mix(c, c * .55 + pearlAt(q * 2.2) * .5, .45);
  return mix(c, vec3(1.), smoothstep(.55, 1.35, face * .75 + gleam));
}
`;
