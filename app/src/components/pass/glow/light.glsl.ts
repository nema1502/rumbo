// Lo que las dos pinturas de la credencial comparten: dónde está cada punto, qué luces lo alcanzan y cómo se corta un borde.
// Las medidas van en px de CSS y se cuentan desde el centro de la credencial, con la y hacia abajo, como en la página.
export const LIGHT = `#version 300 es
precision highp float;
uniform vec2 uSize, uAt, uHalf, uLight;
uniform float uDensity, uRound;
uniform float uGlow[5];
uniform float uWave;
out vec4 color;
const float TAU = 6.2831853;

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
`;
