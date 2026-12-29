// "El día otra vez": un día de verdad contado en un minuto. Termina en los mismos totales, nada se cuenta antes de su hora,
// los votos salen recién al cierre, y los ratos vacíos no se comen el minuto.
import assert from "node:assert/strict";
import { test } from "node:test";

const { FIREWORKS_SECONDS } = await import("../src/lib/medianoche.ts");
const { ACT_ONE_SECONDS } = await import("../src/world/midnight-show.ts");
const { REPLAY_SECONDS, replayOf } = await import("../src/world/replay.ts");
const { handedOut, servingNow, tableOf } = await import("../src/world/tables.ts");

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const spread = (count, from, to) => Array.from({ length: count }, (_, i) => Math.round(from + ((to - from) * i) / Math.max(1, count - 1)));

/** Un taller: cuatro a la mañana, casi todos en diez minutos y uno al final. Con auspicio y sin mesas. */
function workshop() {
  const entered = [0, 15, 30, 45, 28 * MINUTE, ...spread(29, 47 * MINUTE, 58 * MINUTE), 96 * MINUTE];
  const counted = entered.map((at) => at + 4);
  return {
    startedAt: "2026-08-22T15:05:00.000Z",
    entered,
    counted,
    stamps: [],
    raffled: entered,
    served: [],
    voteOpened: null,
    voteClosed: null,
    raffleLocked: null,
    raffleDrawn: null,
    midnight: null,
    ended: 2 * HOUR,
    final: {
      registered: 49,
      entered: 35,
      handed: {},
      stamps: 0,
      sponsor: { perPerson: 1, deposited: 49, paid: 35, returned: 14, counted: 35, closed: true },
      vote: null,
      raffle: null,
      ended: true,
    },
  };
}

const meal = (id, at) => ({ id, name: id, kind: id.startsWith("lunch") ? "lunch" : "other", templateKey: id, delivered: at.length, at });

/** Una hackatón de dos días, con comida, café, stands, votación y sorteo. */
function hackathon() {
  const entered = spread(150, 0, 3 * HOUR);
  const served = [
    meal("breakfast-1", spread(90, 5 * MINUTE, 2 * HOUR)),
    meal("lunch-1", spread(140, 3.5 * HOUR, 5 * HOUR)),
    meal("breakfast-2", spread(100, 24 * HOUR, 26 * HOUR)),
    meal("lunch-2", spread(130, 27 * HOUR, 28 * HOUR)),
    meal("sponsorCoffee", spread(80, HOUR, 27 * HOUR)),
  ];
  return {
    startedAt: "2026-11-28T13:00:00.000Z",
    entered,
    counted: entered.slice(0, 120),
    stamps: spread(300, HOUR, 27 * HOUR),
    raffled: entered.slice(0, 130),
    served,
    voteOpened: 28 * HOUR,
    voteClosed: 29 * HOUR,
    raffleLocked: 29.5 * HOUR,
    raffleDrawn: 29.6 * HOUR,
    midnight: null,
    ended: 30 * HOUR,
    final: {
      registered: 200,
      entered: 150,
      handed: { food: 130, coffee: 80 },
      stamps: 300,
      sponsor: { perPerson: 0.5, deposited: 100, paid: 60, returned: 40, counted: 120, closed: true },
      vote: { status: "closed", voted: 88, results: [{ label: "Agua clara", votes: 50 }, { label: "Mapa de ferias", votes: 38 }] },
      raffle: { eligible: 130, frozen: true, winner: 17 },
      ended: true,
    },
  };
}

const everySecond = (replay) => Array.from({ length: replay.seconds * 4 + 1 }, (_, i) => i / 4);

test("el día termina en los totales de verdad, y un instante antes las horas ya sumaban lo mismo", () => {
  for (const log of [workshop(), hackathon()]) {
    const replay = replayOf(log);
    assert.equal(replay.seconds, REPLAY_SECONDS);
    assert.deepEqual(replay.at(replay.seconds).world, log.final);
    const beforeEnd = everySecond(replay).map((second) => replay.at(second).world).findLast(({ ended }) => !ended);
    for (const total of ["registered", "entered", "stamps", "handed", "vote", "raffle"]) assert.deepEqual(beforeEnd[total], log.final[total], total);
    assert.deepEqual(beforeEnd.sponsor, { ...log.final.sponsor, closed: false });
  }
});

test("empieza sin nadie adentro, y ningún total baja en todo el día", () => {
  const replay = replayOf(hackathon());
  const first = replay.at(0).world;
  assert.deepEqual([first.entered, first.stamps, first.sponsor.counted, first.sponsor.paid, first.sponsor.returned], [0, 0, 0, 0, 100]);
  assert.deepEqual([first.vote.status, first.raffle.eligible, first.raffle.frozen], ["ready", 0, false]);
  let before = first;
  for (const second of everySecond(replay)) {
    const { world } = replay.at(second);
    for (const read of [(w) => w.entered, (w) => w.stamps, (w) => w.handed.coffee, (w) => w.sponsor.counted, (w) => w.raffle.eligible]) {
      assert.ok(read(world) >= read(before), `${read} en el segundo ${second}`);
    }
    before = world;
  }
});

test("los votos no se cuentan antes del cierre: salen todos juntos, con el resultado", () => {
  const log = hackathon();
  const replay = replayOf(log);
  const votes = everySecond(replay).map((second) => replay.at(second).world.vote);
  for (const vote of votes) assert.ok(vote.status === "closed" ? vote.voted === 88 : vote.voted === 0 && vote.results === null);
  assert.deepEqual([...new Set(votes.map(({ status }) => status))], ["ready", "open", "closed"]);
});

test("la comida es la de la franja que se está sirviendo, no la suma de todas", () => {
  const log = hackathon();
  const replay = replayOf(log);
  const meals = everySecond(replay).map((second) => servingNow(replay.at(second).served, "food")[0].id);
  assert.deepEqual([...new Set(meals)], ["breakfast-1", "lunch-1", "breakfast-2", "lunch-2"]);
  assert.equal(replay.at(replay.seconds).world.handed.food, 130);
});

test("cada persona tiene su momento: el apuro de la puerta no se va en dos segundos, ni un rato vacío dura veinte", () => {
  const log = workshop();
  const replay = replayOf(log);
  const inside = everySecond(replay).map((second) => ({ second, entered: replay.at(second).world.entered }));
  const secondWith = (people) => inside.find(({ entered }) => entered >= people).second;
  // 29 personas entraron en once minutos de los 96 del día.
  assert.ok(secondWith(34) - secondWith(6) > 20, "la tanda grande se ve entrar");
  const longestWait = Math.max(...inside.slice(1).map(({ entered }, i) => (entered > 0 && entered < 35 ? inside.findIndex((later) => later.entered > entered) - i - 1 : 0)));
  assert.ok(longestWait / 4 < 8, `el rato más largo sin nadie dura ${longestWait / 4} segundos`);
});

test("el reloj muestra la hora de verdad y nunca vuelve atrás", () => {
  const log = workshop();
  const replay = replayOf(log);
  const start = Date.parse(log.startedAt);
  const clocks = everySecond(replay).map((second) => replay.clockAt(second));
  assert.ok(clocks.every((clock, i) => i === 0 || clock >= clocks[i - 1]));
  assert.ok(clocks[0] < start, "arranca un rato antes de la primera entrada");
  assert.equal(clocks.at(-1), start + 2 * HOUR * 1000);
});

test("se puede saltar a lo que el evento tuvo, y a nada más", () => {
  assert.deepEqual(replayOf(workshop()).moments.map(({ id }) => id), ["doors", "end"]);
  const replay = replayOf(hackathon());
  assert.deepEqual(replay.moments.map(({ id }) => id), ["doors", "food", "vote", "raffle", "end"]);
  const at = (id) => replay.at(replay.moments.find((moment) => moment.id === id).second).world;
  assert.equal(at("doors").entered, 1);
  assert.equal(at("vote").vote.status, "open");
  assert.equal(at("raffle").raffle.frozen, true);
  assert.equal(at("end").ended, true);
  // La red no contestó cómo fue la votación: no hay nada que ver ahí.
  const silent = hackathon();
  silent.final.vote = null;
  assert.ok(!replayOf(silent).moments.some(({ id }) => id === "vote"));
});

test("con poca gente dura menos, y con nadie no se rompe", () => {
  const few = workshop();
  const three = { ...few, entered: [0, 60, 90], counted: [], raffled: [], final: { ...few.final, entered: 3, sponsor: null } };
  assert.ok(replayOf(three).seconds < 20);
  const empty = { ...few, entered: [], counted: [], raffled: [], ended: null, final: { ...few.final, entered: 0, sponsor: null, ended: false } };
  assert.deepEqual(replayOf(empty).at(0).world, empty.final);
  assert.deepEqual(replayOf(empty).moments, []);
});

test("un evento en curso se repite hasta ahora, sin darlo por terminado", () => {
  const log = { ...workshop(), ended: null };
  log.final = { ...log.final, ended: false, sponsor: { ...log.final.sponsor, closed: false } };
  const replay = replayOf(log);
  assert.deepEqual(replay.at(replay.seconds).world, log.final);
  assert.deepEqual(replay.moments.map(({ id }) => id), ["doors"]);
});

test("con un anticipo, lo que ya se pagó no baja cuando se cuenta desde cero", () => {
  const log = workshop();
  log.final.sponsor = { perPerson: 1, deposited: 49, paid: 40, returned: 9, counted: 35, closed: true };
  assert.deepEqual(replayOf(log).at(0).world.sponsor, { perPerson: 1, deposited: 49, paid: 40, returned: 9, counted: 0, closed: false });
});

// ---------- La medianoche de fin de año ----------

const TWELVE = "2027-01-01T04:00:00.000Z";

/** La fiesta del 31: quince personas entre las nueve y las once y media, y una que entra a los siete segundos del año nuevo. */
function party(changes = {}) {
  const startedAt = "2027-01-01T01:12:00.000Z";
  const midnight = (Date.parse(TWELVE) - Date.parse(startedAt)) / 1000;
  const entered = [...spread(15, 0, 140 * MINUTE), midnight + 7];
  const final = { registered: 18, entered: 16, handed: {}, stamps: 0, sponsor: null, vote: null, raffle: null, ended: true };
  return { ...workshop(), startedAt, entered, counted: [], raffled: entered, midnight, ended: midnight + 4 * HOUR, final, ...changes };
}
const twelveOf = (replay) => replay.moments.find(({ id }) => id === "midnight");

test("la medianoche sale en su lugar del día, y ahí el reloj corre a su ritmo de verdad", () => {
  const replay = replayOf(party());
  assert.ok(replay.seconds <= REPLAY_SECONDS);
  assert.deepEqual(replay.moments.map(({ id }) => id), ["doors", "midnight", "end"]);
  const { second, from } = twelveOf(replay);
  assert.ok(Math.abs(replay.clockAt(second) - Date.parse(TWELVE)) < 1, "son las doce en punto");
  for (const aside of [-5, -1, 3, 12]) assert.ok(Math.abs(replay.clockAt(second + aside) - Date.parse(TWELVE) - aside * 1000) < 1, `${aside}`);
  assert.ok(from >= 0 && second - from > 9 && second - from < 11, "al tocarla se ve entrar corriendo a la gente, y después los últimos cinco números");
  assert.equal(replay.at(second).world.entered, 15);
  assert.equal(replay.at(second + 8).world.entered, 16, "quien entró a las 00:00:07 cruza el puente en medio de los fuegos");
});

test("de la medianoche se repiten la cuenta y el primer acto, y de ahí se pasa a la noche dorada, sin cortar un fuego", () => {
  const replay = replayOf(party());
  const { second } = twelveOf(replay);
  assert.equal(replay.sinceMidnight(second - 5.5), null);
  assert.ok(Math.abs(replay.sinceMidnight(second - 2) + 2) < 1e-9);
  assert.ok(Math.abs(replay.sinceMidnight(second + 9.5) - 9.5) < 1e-9);
  const jump = everySecond(replay).map((at) => replay.sinceMidnight(at)).filter((since) => since !== null);
  jump.forEach((since, i) => assert.ok(i === 0 || since > jump[i - 1], "nunca vuelve atrás"));
  assert.ok(!jump.some((since) => since > ACT_ONE_SECONDS && since < FIREWORKS_SECONDS), "el segundo acto no pasa volando");
  assert.ok(replay.sinceMidnight(replay.seconds) > FIREWORKS_SECONDS, "termina en la noche dorada");
});

test("en un día con de todo, la medianoche también entra en el minuto", () => {
  const log = { ...hackathon(), midnight: 12 * HOUR };
  const replay = replayOf(log);
  assert.equal(replay.seconds, REPLAY_SECONDS);
  assert.deepEqual(replay.moments.map(({ id }) => id), ["doors", "food", "midnight", "vote", "raffle", "end"]);
  assert.deepEqual(replay.at(replay.seconds).world, log.final);
  const clocks = everySecond(replay).map((second) => replay.clockAt(second));
  assert.ok(clocks.every((clock, i) => i === 0 || clock >= clocks[i - 1]));
});

test("si lo último que pasó fue la medianoche, el día termina ahí", () => {
  const log = party({ ended: null });
  log.entered = log.raffled = log.entered.slice(0, 15);
  log.final = { ...log.final, entered: 15, ended: false };
  const replay = replayOf(log);
  assert.deepEqual(replay.at(replay.seconds).world, log.final);
  assert.ok(replay.sinceMidnight(replay.seconds) >= FIREWORKS_SECONDS);
});

test("un día sin medianoche no sabe nada de ella", () => {
  const replay = replayOf(workshop());
  for (const second of everySecond(replay)) assert.equal(replay.sinceMidnight(second), null);
  assert.equal(twelveOf(replay), undefined);
});

// ---------- Las mesas ----------

const benefit = (templateKey, delivered = 0, kind = "other") => ({ id: templateKey ?? kind, name: "", kind, templateKey, delivered });

test("cada canje sale en su mesa, también los que sumó quien organiza", () => {
  assert.equal(tableOf(benefit("dinner-2")), "food");
  assert.equal(tableOf(benefit("sponsorCoffee")), "coffee");
  assert.equal(tableOf(benefit("staffMerch", 0, "merch")), "shirts");
  assert.equal(tableOf(benefit(null, 0, "lunch")), "food");
  assert.equal(tableOf(benefit(null, 0, "merch")), "shirts");
  assert.equal(tableOf(benefit(null)), null, "una foto no tiene mesa en la isla");
});

test("quien retira tarde su almuerzo no hace volver atrás a la mesa del refrigerio", () => {
  const served = [benefit("lunch", 41, "lunch"), benefit("snack", 1), benefit("dinner"), benefit("merch", 9, "merch"), benefit("staffMerch", 4, "merch")];
  assert.deepEqual(handedOut(served), { food: 1, shirts: 13 });
  assert.deepEqual(handedOut([benefit("breakfast"), benefit("lunch", 0, "lunch")]), { food: 0 });
  assert.deepEqual(handedOut([]), {});
});
