// Lo que la isla cuenta sale de los totales y de nada más: el número de cada cartel y las noticias de un momento al
// siguiente. Sin motor, esto es lo que se lee en pantalla y lo que dice el lector.
import assert from "node:assert/strict";
import { test } from "node:test";

const { newsBetween, placeCounts, sponsorWith } = await import("../src/world/totals.ts");

const START = {
  registered: 60,
  entered: 10,
  handed: { food: 4, coffee: 0 },
  stamps: 0,
  sponsor: { perPerson: 0.5, deposited: 30, paid: 4, returned: 0, counted: 8, closed: false },
  vote: { status: "ready", voted: 0, results: null },
  raffle: { eligible: 10, frozen: false, winner: null },
  ended: false,
};
const later = (changes) => ({ ...START, ...changes });

test("el cartel de cada lugar lleva su total, la fuente dice cuánto pagó, y un cero no se escribe", () => {
  assert.deepEqual(placeCounts(START), { food: 4, fountain: 4 });
  const open = later({ stamps: 3, vote: { status: "open", voted: 5, results: null } });
  assert.deepEqual(placeCounts(open), { food: 4, fountain: 4, booths: 3, vote: 5 });
  // Cuántos participan del sorteo se dice cuando la lista se cierra: antes es el mismo número que el de la puerta.
  assert.equal(placeCounts(later({ raffle: { eligible: 10, frozen: true, winner: null } })).raffle, 10);
});

test("cuánta gente entró lo dice el número grande de la pantalla, y la puerta no lo repite", () => {
  assert.equal("gate" in placeCounts(START), false);
});

test("sin cambios no hay noticias, y un total que baja no se anuncia", () => {
  assert.deepEqual(newsBetween(START, START), []);
  assert.deepEqual(newsBetween(START, later({ entered: 9 })), []);
});

test("si entraron cuatro, es una noticia con el total nuevo", () => {
  const after = later({ entered: 14, handed: { food: 6, coffee: 1 } });
  assert.deepEqual(newsBetween(START, after), [
    { kind: "entered", total: 14 },
    { kind: "food", total: 6 },
    { kind: "coffee", total: 1 },
  ]);
});

test("la votación avisa cuando abre, mientras suben los votos y cuando cierra", () => {
  const open = later({ vote: { status: "open", voted: 0, results: null } });
  const voted = later({ vote: { status: "open", voted: 5, results: null } });
  const closed = later({ vote: { status: "closed", voted: 8, results: [{ label: "Agua clara", votes: 8 }] } });
  assert.deepEqual(newsBetween(START, open), [{ kind: "voteOpened" }]);
  assert.deepEqual(newsBetween(open, voted), [{ kind: "voted", total: 5 }]);
  assert.deepEqual(newsBetween(voted, closed), [{ kind: "voteClosed" }]);
});

test("el sorteo, el auspicio y el final se anuncian una sola vez", () => {
  const locked = later({ raffle: { eligible: 10, frozen: true, winner: null } });
  const drawn = later({ raffle: { eligible: 10, frozen: true, winner: 7 } });
  assert.deepEqual(newsBetween(START, locked), [{ kind: "raffleLocked", eligible: 10 }]);
  assert.deepEqual(newsBetween(locked, drawn), [{ kind: "raffleWinner", pass: 7 }]);
  assert.deepEqual(newsBetween(drawn, drawn), []);

  const over = later({ ended: true, sponsor: { ...START.sponsor, closed: true, returned: 26 } });
  assert.deepEqual(newsBetween(START, over), [{ kind: "sponsorClosed", returned: 26 }, { kind: "ended" }]);
  assert.deepEqual(newsBetween(over, over), []);
});

test("un evento sin auspicio, sin votación y sin sorteo cuenta lo que tiene", () => {
  const bare = { ...START, sponsor: null, vote: null, raffle: null, handed: {} };
  assert.deepEqual(placeCounts(bare), {});
  assert.deepEqual(newsBetween(bare, { ...bare, entered: 11, stamps: 1 }), [{ kind: "entered", total: 11 }, { kind: "stamp", total: 1 }]);
});

test("el auspicio con menos gente contada: paga por persona, y lo que ya se adelantó no baja", () => {
  const sponsor = { perPerson: 0.29, deposited: 58, paid: 29, returned: 29, counted: 100, closed: false };
  // 0,29 por cien da un poquito menos de 29 en decimales: eso no es un anticipo.
  assert.deepEqual(sponsorWith(sponsor, 10), { ...sponsor, counted: 10, paid: 0.29 * 10, returned: 58 - 0.29 * 10 });
  const ahead = { ...sponsor, paid: 40, returned: 18 };
  assert.deepEqual(sponsorWith(ahead, 10), { ...ahead, counted: 10 });
});
