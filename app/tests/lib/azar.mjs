// El azar de la isla, siempre el mismo en las pruebas: cada una arranca de la misma semilla, así no depende de la suerte ni de cuál corrió
// antes. Alcanza con importarlo. Para buscar casos raros, con otra semilla: SEMILLA=70 node --test tests/mundo-ronda.test.mjs
import { beforeEach } from "node:test";

const SEED = Number(process.env.SEMILLA) || 1;

/** Vuelve a empezar: lo que se arme desde acá sale igual que la vez anterior. */
export function sameLuck(seed = SEED) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

sameLuck();
beforeEach(() => sameLuck());
