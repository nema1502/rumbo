// Lo que dicen los totales de un evento: el número que lleva cada lugar y qué pasó entre un momento y el siguiente. No
// dibuja nada: lo usan la isla sin motor, los paneles y las pruebas.
import { PLACE_IDS, TABLE_IDS, type PlaceId, type WorldNews, type WorldSponsor, type WorldState } from "./types.ts";

/**
 * El número del cartel de cada lugar. Falta el que no tiene nada para contar todavía, y la puerta: cuánta gente entró es el
 * número grande de la pantalla. El de la fuente son los dólares que ya pagó.
 */
export function placeCounts(state: WorldState): Partial<Record<PlaceId, number>> {
  const counts: Partial<Record<PlaceId, number>> = {
    ...state.handed,
    booths: state.stamps,
    vote: state.vote?.voted,
    raffle: state.raffle?.frozen ? state.raffle.eligible : 0,
    fountain: state.sponsor?.paid,
  };
  // Un cero no dice nada: el cartel aparece con la primera persona.
  for (const id of PLACE_IDS) if (!counts[id]) delete counts[id];
  return counts;
}

/** Menos que esto no es plata: es lo que ensucia una cuenta con decimales. */
const HALF_A_CENT = 0.005;

/** El auspicio cuando había contado a menos gente. Con un anticipo mayor que lo ganado, lo pagado no cambia. */
export function sponsorWith(sponsor: WorldSponsor, counted: number): WorldSponsor {
  const paidAhead = sponsor.paid - sponsor.perPerson * sponsor.counted > HALF_A_CENT;
  const paid = paidAhead ? sponsor.paid : sponsor.perPerson * counted;
  return { ...sponsor, counted, paid, returned: sponsor.deposited - paid };
}

/** Las noticias que se dan con un total. */
type CountedNews = Extract<WorldNews, { total: number }>["kind"];

/**
 * Lo que pasó entre dos totales, en el orden en que se cuenta. Va una noticia por cosa, con el total nuevo: si en tres
 * segundos entraron cuatro personas, alcanza con decirlo una vez. Un total que baja es una corrección y no se anuncia.
 */
export function newsBetween(before: WorldState, after: WorldState): WorldNews[] {
  const news: WorldNews[] = [];
  const grew = (kind: CountedNews, was = 0, now = 0) => {
    if (now > was) news.push({ kind, total: now });
  };
  grew("entered", before.entered, after.entered);
  grew("counted", before.sponsor?.counted, after.sponsor?.counted);
  for (const table of TABLE_IDS) grew(table, before.handed[table], after.handed[table]);
  grew("stamp", before.stamps, after.stamps);

  const status = after.vote?.status;
  const statusChanged = status !== before.vote?.status;
  if (statusChanged && status === "open") news.push({ kind: "voteOpened" });
  // Al cerrar, el resultado es la noticia: los últimos votos ya están contados ahí.
  if (statusChanged && status === "closed") news.push({ kind: "voteClosed" });
  else grew("voted", before.vote?.voted, after.vote?.voted);

  if (after.raffle?.frozen && !before.raffle?.frozen) news.push({ kind: "raffleLocked", eligible: after.raffle.eligible });
  const winner = after.raffle?.winner ?? null;
  if (winner !== null && winner !== (before.raffle?.winner ?? null)) news.push({ kind: "raffleWinner", pass: winner });

  if (after.sponsor?.closed && !before.sponsor?.closed) news.push({ kind: "sponsorClosed", returned: after.sponsor.returned });
  if (after.ended && !before.ended) news.push({ kind: "ended" });
  return news;
}
