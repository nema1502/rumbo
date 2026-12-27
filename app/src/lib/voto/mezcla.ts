// Cuándo conviene votar. Cada voto dice con cuánta gente en la lista se armó: si alguien se anota y vota enseguida, su
// voto sale con una lista que existe recién desde que se anotó, y se puede adivinar que es suyo aunque haya mucha gente.
// Por eso se espera a que se anoten algunas personas más, o unos minutos si no viene nadie.

/** Con menos votos que estos el secreto no se promete: entre tan pocos, cuál es de quién se puede adivinar. */
export const VOTES_FOR_SECRECY = 10;

/** Cuántas personas se tienen que anotar después. */
export const MIX_PEOPLE = 5;
/** Si no se anota nadie más: entre dos y cuatro minutos, al azar, para que la espera misma no delate a nadie. */
const WAIT_MIN_MS = 2 * 60_000;
const WAIT_SPREAD_MS = 2 * 60_000;

/** Desde qué momento se puede votar aunque no se haya anotado nadie más. */
export function opensAtFrom(now: number, random: () => number = Math.random): number {
  return Math.round(now + WAIT_MIN_MS + random() * WAIT_SPREAD_MS);
}

/** Si se puede decir que nadie sabe qué votó nadie. Con todos los votos en la misma opción se sabe qué eligió cada persona, sean cuantos sean. */
export function isSecret(votes: number, results: ReadonlyArray<{ votes: number | null }> = []): boolean {
  return votes >= VOTES_FOR_SECRECY && !results.some((option) => option.votes === votes);
}

export function isMixed(opensAt: number, peopleAfter: number, now: number): boolean {
  return peopleAfter >= MIX_PEOPLE || now >= opensAt;
}
