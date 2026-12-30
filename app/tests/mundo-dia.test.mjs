// El día de la isla (src/world/engine/day), sin placa de video ni navegador: qué pasa cuando llegan totales nuevos, en qué
// orden, cuánto espera cada número y cuándo suben los faroles. Al final se corre un día entero con gente que camina de
// verdad, y se mira que nadie se mueva sin un motivo y que ningún número quede atrás.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/azar.mjs";

const { LEAP, Ledger, PATIENCE_SECONDS, SPREAD_SECONDS } = await import("../src/world/engine/day/ledger.ts");
const { BATCH, DELAY_SECONDS } = await import("../src/world/engine/day/lantern-release.ts");
const { momentsBetween } = await import("../src/world/engine/day/moments.ts");
const { planColumns } = await import("../src/world/engine/day/columns.ts");
const { figuresFor, MAX_FIGURES } = await import("../src/world/engine/day/cast.ts");
const { Day } = await import("../src/world/engine/day/day.ts");
const { Crowd } = await import("../src/world/engine/crowd/crowd.ts");
const { Rim, seatAt } = await import("../src/world/engine/crowd/rim.ts");
const { Spots } = await import("../src/world/engine/crowd/spots.ts");
const { Timeline } = await import("../src/world/engine/kit/timeline.ts");
const { momentAt } = await import("../src/world/engine/view/daylight.ts");
const { frameDiscs } = await import("../src/world/engine/view/framing.ts");
const { QualityWatch, QUALITY_LEVELS } = await import("../src/world/engine/view/quality.ts");
const { skylineOf } = await import("../src/world/engine/themes/skyline.ts");
const { placePoint } = await import("../src/world/places.ts");
const { replayOf } = await import("../src/world/replay.ts");

/** Los totales de un momento: cien personas inscriptas y todo en cero, más lo que se diga. */
const totals = (changes = {}) => ({
  registered: 100,
  entered: 0,
  handed: { food: 0, coffee: 0, shirts: 0 },
  stamps: 0,
  sponsor: { perPerson: 0.5, deposited: 50, paid: 0, returned: 50, counted: 0, closed: false },
  vote: { status: "ready", voted: 0, results: null },
  raffle: { eligible: 0, frozen: false, winner: null },
  ended: false,
  ...changes,
});
const voting = (voted, status = "open") => totals({ vote: { status, voted, results: null } });

/** Un azar que siempre da lo mismo. */
const half = () => 0.5;

/** Corre el cuaderno hasta esa hora, dando por visto cada hecho apenas empieza. */
function showAllDue(ledger, now) {
  for (const fact of ledger.due(now)) ledger.show(fact);
}

// ---------- De totales a hechos ----------

test("si entraron cuatro, son cuatro hechos, repartidos en los tres segundos que pasaron", () => {
  const ledger = new Ledger(totals(), half);
  assert.equal(ledger.receive(totals({ entered: 4 }), 10).follow, true);
  assert.equal(ledger.stillToEnter, 4);
  const starts = [];
  for (let now = 10; now <= 10 + SPREAD_SECONDS; now += 0.25) for (const fact of ledger.due(now)) starts.push([fact.kind, now]);
  assert.deepEqual(starts.map(([kind]) => kind), ["entered", "entered", "entered", "entered"]);
  assert.equal(new Set(starts.map(([, now]) => now)).size, 4, "no salen todos juntos");
  assert.equal(ledger.stillToEnter, 0);
});

test("sin un cambio no hay hechos: nadie camina porque sí", () => {
  const ledger = new Ledger(totals({ entered: 30 }));
  assert.deepEqual(ledger.receive(totals({ entered: 30 }), 3), { follow: true, moments: [], rounds: [] });
  assert.deepEqual(ledger.due(1000), []);
  assert.equal(ledger.releaseLanterns(1000), 0);
});

test("quien entró antes de abrir la pantalla ya está adentro: no vuelve a entrar", () => {
  const ledger = new Ledger(totals({ entered: 57 }));
  assert.equal(ledger.shown.entered, 57);
  assert.deepEqual(ledger.due(1000), []);
});

test("un número sube cuando se vio, y si nadie llega, a los seis segundos", () => {
  const ledger = new Ledger(totals(), half);
  ledger.receive(totals({ entered: 1 }), 0);
  const [fact] = ledger.due(SPREAD_SECONDS);
  assert.equal(ledger.shown.entered, 0, "todavía viene por el puente");
  assert.deepEqual(ledger.overdue(fact.startsAt + PATIENCE_SECONDS - 0.01), []);
  assert.deepEqual(ledger.overdue(fact.startsAt + PATIENCE_SECONDS), [fact]);
  assert.equal(ledger.show(fact), 1);
  assert.equal(ledger.shown.entered, 1);
  assert.equal(ledger.show(fact), null, "llegar tarde no suma otra vez");
  assert.equal(ledger.shown.entered, 1);
});

test("si algo baja o salta de golpe, se empieza de nuevo desde ahí", () => {
  const ledger = new Ledger(totals({ entered: 20 }));
  assert.equal(ledger.receive(totals({ entered: 19 }), 0).follow, false);
  assert.equal(ledger.receive(totals({ entered: 20 + LEAP + 1 }), 0).follow, false);
  assert.equal(ledger.receive(totals({ entered: 20 + LEAP }), 0).follow, true);
});

test("cuando una mesa pasa a otra comida, su cuenta vuelve a empezar y lo demás sigue", () => {
  const ledger = new Ledger(totals({ entered: 40, handed: { food: 38, coffee: 5 } }), half);
  const reading = ledger.receive(totals({ entered: 41, handed: { food: 0, coffee: 6 } }), 0);
  assert.deepEqual(reading.rounds, ["food"]);
  assert.equal(ledger.shown.handed.food, 0);
  assert.deepEqual(ledger.due(SPREAD_SECONDS).map(({ kind }) => kind).sort(), ["coffee", "entered"]);
});

test("una mesa que el evento no tiene no aparece en los números", () => {
  assert.deepEqual(new Ledger(totals({ handed: { coffee: 3 } })).shown.handed, { coffee: 3 });
});

test("si el auspicio o la votación no contestan una vez, sigue valiendo lo último que se supo", () => {
  const ledger = new Ledger(totals({ vote: { status: "open", voted: 10, results: null } }));
  assert.equal(ledger.receive(totals({ entered: 1, sponsor: null, vote: null, raffle: null }), 0).follow, true);
  assert.equal(ledger.shown.vote.voted, 10);
  assert.equal(ledger.shown.sponsor.deposited, 50);
});

test("el auspicio se cuenta por persona, y con todas a la vista valen las cifras del servidor", () => {
  const ledger = new Ledger(totals(), half);
  const sponsor = { perPerson: 0.1, deposited: 10, paid: 0.3, returned: 9.7, counted: 3, closed: false };
  ledger.receive(totals({ sponsor }), 0);
  const [first, ...rest] = ledger.due(SPREAD_SECONDS);
  ledger.show(first);
  assert.deepEqual(ledger.shown.sponsor, { ...sponsor, counted: 1, paid: 0.1, returned: 9.9 });
  for (const fact of rest) ledger.show(fact);
  assert.equal(ledger.shown.sponsor, sponsor, "0,1 por 3 en decimales no da 0,3: se muestra lo que dijo el servidor");
});

// ---------- Los faroles ----------

test("los faroles suben de a cinco, y entre tres y siete segundos después", () => {
  const ledger = new Ledger(voting(0), half);
  ledger.receive(voting(4), 0);
  assert.equal(ledger.releaseLanterns(100), 0, "con cuatro votos no sube ninguno: se sabría de quiénes son");
  ledger.receive(voting(13), 100);
  assert.equal(ledger.releaseLanterns(100 + DELAY_SECONDS.min - 0.01), 0);
  assert.equal(ledger.shown.vote.voted, 0, "el número sube con ellos");
  assert.equal(ledger.releaseLanterns(100 + DELAY_SECONDS.max), 2 * BATCH);
  assert.equal(ledger.shown.vote.voted, 2 * BATCH);
});

test("la espera de los faroles es al azar: no dice en qué momento se votó", () => {
  const waitFor = (random) => {
    const ledger = new Ledger(voting(0), random);
    ledger.receive(voting(BATCH), 0);
    let now = 0;
    while (ledger.releaseLanterns(now) === 0) now += 0.1;
    return now;
  };
  assert.ok(waitFor(() => 0) < waitFor(() => 0.99) - 3);
});

test("al cerrar la votación suben los que faltaban, y el total es el exacto", () => {
  const ledger = new Ledger(voting(10), half);
  const { moments } = ledger.receive(voting(12, "closed"), 50);
  assert.deepEqual(moments, [{ kind: "voteClosed" }]);
  assert.equal(ledger.releaseLanterns(50), 2);
  assert.equal(ledger.shown.vote.voted, 12);
});

test("cuando empieza otra votación, los faroles de la anterior se van", () => {
  const ledger = new Ledger(voting(40, "closed"));
  assert.equal(ledger.receive(voting(0, "ready"), 0).follow, false);
});

test("el resultado: una columna por opción, y si son muchas, las cinco más votadas", () => {
  const few = [{ label: "A", votes: 3 }, { label: "B", votes: 9 }];
  assert.deepEqual(planColumns(few, 12).options, few, "en el orden de siempre");
  assert.deepEqual(planColumns(few, 12).lanterns, [3, 9], "un farol por voto");
  assert.deepEqual(planColumns(few, 6).lanterns, [2, 5], "con más votos que faroles, en proporción");
  const teams = Array.from({ length: 32 }, (_, i) => ({ label: `Equipo ${i}`, votes: i }));
  assert.deepEqual(planColumns(teams, 260).options.map(({ votes }) => votes), [31, 30, 29, 28, 27]);
});

// ---------- Lo que pasa una sola vez ----------

test("cada momento del día se anuncia una vez, y en su orden", () => {
  const ready = totals();
  const locked = totals({ raffle: { eligible: 64, frozen: true, winner: null } });
  const drawn = totals({ raffle: { eligible: 64, frozen: true, winner: 47 } });
  assert.deepEqual(momentsBetween(ready, voting(0)), [{ kind: "voteOpened" }]);
  assert.deepEqual(momentsBetween(voting(0), voting(30, "closed")), [{ kind: "voteClosed" }]);
  assert.deepEqual(momentsBetween(ready, locked), [{ kind: "raffleLocked", eligible: 64 }]);
  assert.deepEqual(momentsBetween(locked, drawn), [{ kind: "raffleWinner", pass: 47 }]);
  assert.deepEqual(momentsBetween(drawn, drawn), []);
  const closing = totals({ sponsor: { perPerson: 0.5, deposited: 50, paid: 32, returned: 18, counted: 64, closed: true }, ended: true });
  assert.deepEqual(momentsBetween(ready, closing), [{ kind: "sponsorClosed", returned: 18 }, { kind: "ended" }]);
});

// ---------- Cuántas personas se ven, y dónde ----------

test("hasta trescientas personas, un muñeco es una persona; con más, siempre queda quien cruce el puente", () => {
  assert.deepEqual(figuresFor(60, 0), { inside: 0, waiting: 60 });
  assert.deepEqual(figuresFor(200, 150), { inside: 150, waiting: 50 });
  assert.deepEqual(figuresFor(300, 299), { inside: 299, waiting: 1 });
  for (const [registered, entered] of [[301, 300], [500, 20], [500, 400], [1000, 990]]) {
    const { inside, waiting } = figuresFor(registered, entered);
    assert.ok(inside + waiting <= MAX_FIGURES, `${registered} y ${entered}`);
    assert.ok(waiting > 0, `con ${registered - entered} afuera, alguien se tiene que ver`);
  }
});

test("en el aro nadie tapa la salida del puente, y con mucha gente van dos filas", () => {
  for (const total of [1, 60, 118, 200, 300]) {
    const seats = Array.from({ length: total }, (_, i) => seatAt(i, total));
    for (const { angle } of seats) assert.ok(angle > 0.1 && angle < Math.PI * 2 - 0.1, `${total}: ${angle}`);
    const rows = new Set(seats.map(({ radius }) => (radius > 20 ? "atrás" : "adelante")));
    assert.equal(rows.size, total > 118 ? 2 : 1);
  }
});

// ---------- Lo que decide la cámara y la luz ----------

test("lo que se pide ver entra en el hueco que dejan los paneles, en un celular y en la pared", () => {
  const ring = [{ x: 0, y: 1, z: 0, radius: 20 }];
  const center = { x: 0, y: 0, z: 0 };
  for (const room of [{ width: 1.6, height: 1 }, { width: 0.46, height: 0.5 }, { width: 1.03, height: 0.7 }]) {
    const near = frameDiscs(ring, center, { turn: -0.5, tilt: 0.7 }, room);
    const smaller = frameDiscs(ring, center, { turn: -0.5, tilt: 0.7 }, { width: room.width / 2, height: room.height / 2 });
    assert.ok(near.distance > 30 && near.distance < 229, `${room.width} por ${room.height}: ${near.distance}`);
    assert.ok(smaller.distance > near.distance, "con menos lugar, de más lejos");
  }
});

test("la luz sigue la hora: mediodía, atardecer y noche", () => {
  assert.equal(momentAt(10.5), 1);
  assert.equal(Math.round(momentAt(18.2) * 1000), 2000);
  assert.equal(momentAt(22), 4);
  assert.equal(momentAt(3), 4);
  assert.equal(momentAt(24), momentAt(0));
  let last = momentAt(7);
  for (let hour = 7; hour <= 23; hour += 0.1) {
    assert.ok(momentAt(hour) >= last, `a las ${hour} la luz vuelve para atrás`);
    last = momentAt(hour);
  }
});

test("la ciudad se escribe como se quiera, y una que no conocemos tiene su pueblito", () => {
  assert.equal(skylineOf("Santa Cruz de la Sierra"), "trees");
  assert.equal(skylineOf("  la   PAZ "), "snowPeaks");
  assert.equal(skylineOf("Potosí, Bolivia"), "redMountain");
  assert.equal(skylineOf("Lima"), "town");
  assert.equal(skylineOf(""), "town");
});

// ---------- La máquina ----------

/** Pasa cuadros de esa duración y cuenta qué fue diciendo. */
function watchFrames(watch, frame, seconds) {
  const verdicts = { keep: 0, lower: 0, giveUp: 0 };
  for (let time = 0; time < seconds && verdicts.giveUp === 0; time += frame) verdicts[watch.sample(frame)]++;
  return verdicts;
}

test("si la máquina llega, no se toca nada", () => {
  const watch = new QualityWatch();
  assert.deepEqual({ ...watchFrames(watch, 1 / 60, 60), keep: 0 }, { keep: 0, lower: 0, giveUp: 0 });
  assert.equal(watch.level, 0);
});

test("si le cuesta, baja de a un escalón; a treinta cuadros por segundo queda en el último y no se rinde", () => {
  const watch = new QualityWatch();
  const { lower, giveUp } = watchFrames(watch, 1 / 30, 60);
  assert.equal(lower, QUALITY_LEVELS.length - 1);
  assert.equal(giveUp, 0);
});

test("si va a los saltos se rinde, y un cuadro largo suelto no cuenta: la pestaña estaba dormida", () => {
  assert.equal(watchFrames(new QualityWatch(), 0.2, 30).giveUp, 1);
  const watch = new QualityWatch();
  assert.equal(watch.sample(45), "keep");
  assert.equal(watchFrames(watch, 1 / 60, 20).giveUp, 0);
});

// ---------- Un día entero ----------

/** Una isla sin dibujo: la gente camina de verdad, y de lo demás solo se anota que se pidió. */
function bareIsland(places) {
  const crowd = new Crowd();
  const timeline = new Timeline();
  const calls = { welcome: 0, coins: 0, lanterns: 0 };
  const stage = {
    crowd,
    timeline,
    rim: new Rim(crowd, timeline),
    spots: new Spots(),
    still: false,
    accent: "#e8541e",
    joy: 0,
    viewer: { x: 24, z: 55 },
    has: (place) => places.includes(place),
    pointAt: (place, { x, z }) => ({ x: placePoint(place).x + x, z: placePoint(place).z + z }),
    someBooth: () => ({ x: 0, z: 0, heading: 0 }),
    welcome: () => calls.welcome++,
    serve: () => {},
    stamp: () => {},
    tossCoin: (onLanded) => {
      calls.coins++;
      timeline.after(1, onLanded);
    },
    fillFountain: () => {},
    returnCoins: () => {},
    openVote: () => {},
    raiseLanterns: (count) => (calls.lanterns += count),
    clearLanterns: () => (calls.lanterns = 0),
    showResults: () => {},
    lockRaffle: () => {},
    celebrate: () => {},
    milestone: () => {},
  };
  stage.spots.survey(({ x, z }) => Math.hypot(x, z) < 9);
  return { stage, crowd, timeline, calls };
}

const STEP = 1 / 30;

function openDay(state, places = ["gate", "food", "coffee", "shirts", "booths", "fountain", "vote", "raffle"]) {
  const island = bareIsland(places);
  const news = [];
  let shown = null;
  const day = new Day(island.stage, state, { onNews: (item) => news.push(item), onShown: (totals) => (shown = totals) });
  const run = (seconds, onStep = () => {}) => {
    for (let time = 0; time < seconds; time += STEP) {
      day.step(STEP, STEP);
      island.timeline.advance(STEP);
      island.crowd.step(STEP, () => 0);
      onStep();
    }
  };
  return { ...island, day, news, run, shown: () => shown };
}

const walking = (crowd) => crowd.people.filter((person) => person.route.length > 0);

test("al abrir la pantalla cada quien está en su lugar, y mientras no pase nada nadie camina", () => {
  const { crowd, run, news } = openDay(totals({ entered: 40 }));
  assert.equal(crowd.only("inside").length, 40);
  assert.equal(crowd.only("waiting").length, 60);
  run(20, () => assert.deepEqual(walking(crowd), []));
  assert.equal(crowd.only("inside").length, 40);
  assert.deepEqual(news, [], "lo que ya pasó no es noticia");
});

test("si entraron cuatro, cuatro personas cruzan el puente, y el número sube con cada una", () => {
  const { crowd, day, run, news, calls, shown } = openDay(totals({ entered: 10 }));
  day.receive(totals({ entered: 14 }));
  const crossed = new Set();
  run(12, () => crowd.only("arriving").forEach((person) => crossed.add(person)));
  assert.equal(crossed.size, 4);
  assert.equal(calls.welcome, 4);
  assert.equal(crowd.only("inside").length, 14);
  assert.equal(crowd.only("waiting").length, 86);
  assert.deepEqual(news.map(({ kind, total }) => `${kind} ${total}`), ["entered 11", "entered 12", "entered 13", "entered 14"]);
  assert.equal(shown().entered, 14);
});

test("quien retira algo hace la fila y vuelve con su plato, y nadie pasa dos veces por la misma mesa", () => {
  const { crowd, day, run, shown } = openDay(totals({ entered: 20 }));
  day.receive(totals({ entered: 20, handed: { food: 6, coffee: 0, shirts: 2 } }));
  const plates = new Set();
  run(40, () => crowd.people.filter(({ carrying }) => carrying === "plate").forEach((person) => plates.add(person)));
  assert.equal(plates.size, 6);
  assert.equal(crowd.people.filter(({ served }) => served.has("food")).length, 6);
  assert.equal(crowd.people.filter(({ look }) => look.top === "#e8541e").length, 2, "la polera queda puesta");
  assert.deepEqual(shown().handed, { food: 6, coffee: 0, shirts: 2 });
});

test("los votos no mueven a nadie: suben los faroles y ninguna persona va hasta el faro", () => {
  const { crowd, day, run, calls } = openDay(totals({ entered: 30, vote: { status: "open", voted: 0, results: null } }));
  day.receive(totals({ entered: 30, vote: { status: "open", voted: 12, results: null } }));
  run(10, () => assert.deepEqual(walking(crowd), []));
  assert.equal(calls.lanterns, 10);
});

test("la moneda cae por persona contada, aunque haya entrado más gente", () => {
  const sponsor = { perPerson: 0.5, deposited: 50, paid: 1, returned: 49, counted: 2, closed: false };
  const { day, run, calls } = openDay(totals());
  day.receive(totals({ entered: 3, sponsor }));
  run(12);
  assert.equal(calls.coins, 2);
  assert.equal(calls.welcome, 3);
});

test("un día entero, pedido cada tres segundos: ningún número se adelanta, y ninguno queda atrás más de lo que se dijo", () => {
  const entered = (time) => Math.min(80, Math.floor(time * 1.1));
  const at = (time) =>
    totals({
      entered: entered(time),
      handed: { food: Math.floor(entered(time - 20) * 0.9), coffee: Math.floor(entered(time - 10) * 0.7), shirts: Math.min(30, entered(time - 8)) },
      stamps: Math.max(0, Math.floor(time - 15)),
    });
  const positive = (state) => ({ ...state, entered: Math.max(0, state.entered), handed: Object.fromEntries(Object.entries(state.handed).map(([k, n]) => [k, Math.max(0, n)])) });
  const { day, run, shown, crowd } = openDay(positive(at(0)));
  const polls = [{ time: 0, state: positive(at(0)) }];
  for (let time = SPREAD_SECONDS; time <= 120; time += SPREAD_SECONDS) {
    const state = positive(at(time));
    day.receive(state);
    polls.push({ time, state });
    run(SPREAD_SECONDS);
    const now = time + SPREAD_SECONDS;
    const old = polls.filter((poll) => poll.time <= now - SPREAD_SECONDS - PATIENCE_SECONDS - STEP).at(-1)?.state ?? polls[0].state;
    for (const read of [(s) => s.entered, (s) => s.stamps, (s) => s.handed.food, (s) => s.handed.coffee, (s) => s.handed.shirts]) {
      assert.ok(read(shown()) <= read(state), `a los ${now} s un número se adelantó`);
      assert.ok(read(shown()) >= read(old), `a los ${now} s un número quedó atrás`);
    }
  }
  run(15);
  assert.equal(crowd.only("inside").length, 80);
  assert.equal(shown().entered, 80);
});

// ---------- "El día otra vez" ----------

/** Una mañana apurada: 120 personas en media hora, cada una con su moneda enseguida y su polera a los pocos minutos. */
function busyMorning() {
  const entered = Array.from({ length: 120 }, (_, i) => i * 15);
  const [counted, shirts] = [entered.map((at) => at + 3), entered.slice(0, 100).map((at) => at + 20)];
  const lunch = Array.from({ length: 90 }, (_, i) => 3 * 3600 + i * 20);
  const benefit = (id, kind, at) => ({ id, name: id, kind, templateKey: id, delivered: at.length, at });
  return {
    startedAt: "2026-11-28T13:00:00.000Z",
    entered, counted, stamps: [], raffled: entered,
    served: [benefit("lunch", "lunch", lunch), benefit("merch", "merch", shirts)],
    voteOpened: null, voteClosed: null, raffleLocked: null, raffleDrawn: null, midnight: null, ended: null,
    final: totals({
      registered: 150, entered: 120, handed: { food: 90, shirts: 100 }, vote: null,
      sponsor: { perPerson: 0.5, deposited: 75, paid: 60, returned: 15, counted: 120, closed: false },
      raffle: { eligible: 120, frozen: false, winner: null },
    }),
  };
}

test("en todo el minuto, ninguna mesa, moneda o lista se adelanta a la puerta, y al final están los totales de verdad", () => {
  const replay = replayOf(busyMorning());
  const { day, run, shown, news } = openDay(replay.at(0).world);
  const inside = new Map([["entered", 0]]);
  let heard = 0;
  const check = (second) => {
    const { entered, handed, sponsor, raffle } = shown();
    for (const [what, count] of Object.entries({ poleras: handed.shirts, almuerzos: handed.food, monedas: sponsor.counted, sorteo: raffle.eligible })) {
      assert.ok(count <= entered, `segundo ${second}: ${count} ${what} con ${entered} personas adentro`);
    }
    // La cinta dice lo mismo que los números.
    for (; heard < news.length; heard++) {
      const { kind, total } = news[heard];
      if (kind === "entered") inside.set("entered", total);
      else assert.ok(total <= inside.get("entered"), `segundo ${second}: la cinta dice ${kind} ${total} con ${inside.get("entered")} adentro`);
    }
  };
  for (let second = 0.5; second <= replay.seconds; second += 0.5) {
    day.receive(replay.at(second).world);
    run(0.5, () => check(second));
  }
  run(20, () => check("final"));
  assert.deepEqual(shown(), replay.at(replay.seconds).world);
});
