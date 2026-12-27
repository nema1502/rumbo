// El último paso de cada cuadro del video: la credencial, inclinada, encima de su luz, y todo pasado a los colores del video (BT.709,
// los de cualquier cámara). Lo hace la placa porque cada navegador los pasa a su manera, y el naranja no salía igual en todos los
// celulares. Sale en el orden en que lo quiere el codificador: primero la luz de cada punto, y después el azul y el rojo de cada
// cuatro. Por eso cada punto de este lienzo lleva cuatro números seguidos.
export const FILM = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uBack, uCard;
uniform vec2 uCenter;
// Hacia dónde quedaron el ancho y el alto de la credencial. En z, cuánto se acercan, dicho en distancias de quien mira
uniform vec3 uAcross, uDown;
out vec4 color;

vec3 seen(vec2 p) {
  vec2 whole = vec2(textureSize(uBack, 0)), s = p - uCenter;
  vec4 card = texture(uCard, (inverse(mat2(uAcross.xy + s * uAcross.z, uDown.xy + s * uDown.z)) * s + uCenter) / whole);
  return texture(uBack, p / whole).rgb * (1. - card.a) + card.rgb;
}
float lightOf(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), whole = textureSize(uBack, 0);
  int row = at.y - whole.y, quarter = whole.y / 4;
  vec4 four;
  for (int i = 0; i < 4; i++) {
    int x = at.x * 4 + i;
    if (row < 0) {
      four[i] = 16. + 219. * lightOf(seen(vec2(x, at.y) + .5));
      continue;
    }
    // El azul y el rojo miden la mitad: en cada renglón de este lienzo entran dos de los suyos
    ivec2 spot = ivec2(x % (whole.x / 2), 2 * (row % quarter) + x / (whole.x / 2));
    vec3 c = seen(vec2(2 * spot + 1));
    four[i] = 128. + 224. * (row < quarter ? (c.b - lightOf(c)) / 1.8556 : (c.r - lightOf(c)) / 1.5748);
  }
  color = four / 255.;
}`;
