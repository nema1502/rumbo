// Si este equipo tiene con qué mostrar la isla en tres dimensiones. Se pregunta antes de bajar el motor: sin placa de
// video, el navegador dibujaría con el procesador, y ahí se ve mejor el dibujo (FlatMap.tsx).

/** Los nombres con que se presentan los que dibujan con el procesador. */
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

let answer: boolean | null = null;

/** Se averigua una vez por página: probar cuesta crear y soltar un lienzo. */
export function hasGraphicsCard(): boolean {
  answer ??= askBrowser();
  return answer;
}

function askBrowser(): boolean {
  const context = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!context) return false;
  const names = context.getExtension("WEBGL_debug_renderer_info");
  const card = names ? String(context.getParameter(names.UNMASKED_RENDERER_WEBGL)) : "";
  // Un navegador deja abrir pocos a la vez: este se devuelve enseguida.
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return !SOFTWARE.test(card);
}
