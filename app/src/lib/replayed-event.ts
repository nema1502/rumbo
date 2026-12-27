// Un evento repetido (scripts/replay.mjs) dice en su nombre que lo es, porque el nombre es lo único que muestran las listas. En una
// escena el nombre entero no entra, y lo que se cortaba era esa mitad: acá se separan. El nombre queda arriba, y lo otro va escrito
// entero en la línea de la verdad, en el idioma de quien mira.
const REPLAY = /^(?:Replay with invented names|Repetición con nombres inventados): (.)(.*)$/u;

/** El nombre del evento que se repitió, o null si el evento no es una repetición. */
export function replayedEvent(name: string): string | null {
  const [, first, rest] = REPLAY.exec(name) ?? [];
  return first === undefined ? null : first.toUpperCase() + rest;
}
