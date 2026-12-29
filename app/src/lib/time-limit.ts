// El tiempo límite de un pedido: pasado ese rato se corta, también si el cuerpo quedó a medias. Va aparte porque lo usan la credencial, la
// pared y el voto, y ninguna tiene por qué bajar lo de las otras.

export function timeLimit(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  // Un navegador de antes de 2022 no lo trae (un iPhone 7, un Android 5), y pedírselo tumbaba el pedido entero: ahí lo corta un reloj.
  const limit = new AbortController();
  setTimeout(() => limit.abort(), ms);
  return limit.signal;
}
