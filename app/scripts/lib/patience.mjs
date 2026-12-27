// Lo que usan los guiones largos (pnpm replay y pnpm day) para aguantar que la red de prueba conteste mal un rato: probar de
// nuevo lo que falló, y hacer varias cosas a la vez sin pasarse.
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Un error que no se arregla probando de nuevo. */
export const final = (message) => Object.assign(new Error(message), { final: true });

/** Hace `work` con cada uno, de a `lanes`. */
export async function each(list, lanes, work) {
  const left = [...list];
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let one; (one = left.shift()); ) await work(one);
  }));
}

/**
 * Prueba con calma, varias veces, y cada vez espera más, hasta un minuto. Lo que dice que no de verdad (`final`) no se repite, y
 * un error puede decir cuánto hay que esperar (`wait`, en segundos).
 */
export async function patiently(what, work, { tries, note }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (error.final || attempt === tries) throw error;
      const seconds = Math.max(error.wait ?? 0, Math.min(60, 2 ** attempt));
      note(`${what}: ${String(error.message).split("\n")[0]}. Trying again in ${seconds} s`);
      await sleep(seconds * 1000);
    }
  }
}

/** Una fila para lo que comparte lugar: corren hasta `count` a la vez, y lo demás espera su turno. */
export function lanesOf(count) {
  let free = count;
  const waiting = [];
  return async (work) => {
    if (free > 0) free--;
    else await new Promise((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}
