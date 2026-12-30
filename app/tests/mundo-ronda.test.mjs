// La ronda de la última cuenta (src/world/engine/day): desde que empieza el último minuto y hasta que vuelve la noche, nadie se va a buscar un
// café, nadie cruza por delante del número, y quien llega sobre la hora está en la foto. En la fiesta y en "El día otra vez".
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/azar.mjs";

const { Day } = await import("../src/world/engine/day/day.ts");
const { roundCall } = await import("../src/world/engine/day/round.ts");
const { Crowd } = await import("../src/world/engine/crowd/crowd.ts");
const { Rim } = await import("../src/world/engine/crowd/rim.ts");
const { Spots } = await import("../src/world/engine/crowd/spots.ts");
const { Timeline } = await import("../src/world/engine/kit/timeline.ts");
const { railAt } = await import("../src/world/engine/view/rail.ts");
const { placePoint } = await import("../src/world/places.ts");

const STEP = 1 / 30;

/** Una isla con esa gente adentro y esa otra en el aro, con comida, café y sorteo. */
function party(entered, waiting = 3) {
  const [crowd, timeline] = [new Crowd(), new Timeline()];
  const nothing = () => {};
  const stage = {
    crowd, timeline, rim: new Rim(crowd, timeline), spots: new Spots(), still: false, accent: "#f5c451", joy: 0, posing: false, held: false, viewer: { x: 0, z: -60 },
    has: (id) => ["gate", "food", "coffee", "raffle"].includes(id),
    pointAt: (id, { x, z }) => ({ x: placePoint(id).x + x, z: placePoint(id).z + z }),
    someBooth: () => ({ x: 0, z: 0, heading: 0 }),
    ...Object.fromEntries(["clearLanterns", "raiseLanterns", "openVote", "milestone", "welcome", "serve", "stamp", "lockRaffle", "celebrate"].map((name) => [name, nothing])),
  };
  stage.spots.survey(({ x, z }) => Math.hypot(x, z) < 9);
  const state = (changes = {}) => ({
    registered: entered + waiting, entered, handed: { food: 0, coffee: 0 }, stamps: 0, sponsor: null, vote: null,
    raffle: { eligible: entered, frozen: false, winner: null }, ended: false, ...changes,
  });
  let shown = null;
  const day = new Day(stage, state(), { onNews: nothing, onShown: (totals) => (shown = totals) });
  const run = (seconds, onStep = nothing) => {
    for (let at = 0; at < seconds; at += STEP) {
      day.step(STEP, STEP);
      timeline.advance(STEP);
      crowd.step(STEP, () => 0);
      onStep();
    }
  };
  return { stage, crowd, day, run, state, shown: () => shown };
}

const inside = (crowd) => crowd.only("inside");
/** Quienes no están parados en la ronda. */
const away = (crowd) => inside(crowd).filter(({ x, z, route }) => route.length > 0 || Math.hypot(x, z) > 4.8);

test("lo que se entrega en plena cuenta sube su número, y de la ronda no se mueve nadie", () => {
  const { crowd, day, run, state, shown } = party(15);
  day.gather(false);
  run(46);
  assert.deepEqual(away(crowd), []);
  day.receive(state({ handed: { food: 1, coffee: 3 } }));
  run(5, () => assert.deepEqual(away(crowd), []));
  day.receive(state({ handed: { food: 1, coffee: 5 } }));
  run(8, () => assert.deepEqual(away(crowd), []));
  assert.deepEqual(shown().handed, { food: 1, coffee: 5 });
});

test("quien estaba en una fila cuando empieza el último minuto la deja, y su café se cuenta igual", () => {
  const { crowd, day, run, state, shown } = party(15);
  day.receive(state({ handed: { food: 4, coffee: 5 } }));
  run(3.2);
  assert.ok(inside(crowd).filter(({ busy }) => busy).length > 3, "hay fila");
  day.gather(false);
  run(25);
  assert.deepEqual(away(crowd), []);
  assert.deepEqual(shown().handed, { food: 4, coffee: 5 });
  const front = inside(crowd).filter(({ x, z }) => z > 3.8 && Math.abs(x) < 0.8);
  assert.deepEqual(front.map(({ entry }) => entry).sort(), [0, 1], "también si era quien llegó primero");
});

test("quien llega con la cuenta empezada espera a un lado de la puerta, sin cruzarse, y a las doce está con los demás", () => {
  const { crowd, day, run, state } = party(15);
  day.gather(false);
  run(35);
  // Entran dos, cuando faltan unos veinticinco segundos.
  day.receive(state({ entered: 17 }));
  const late = new Set();
  const seen = [];
  run(24, () => {
    for (const person of crowd.only("arriving")) late.add(person);
    for (const person of late) if (person.role === "inside") seen.push(person.z);
  });
  assert.equal(late.size, 2);
  const eye = railAt(-5, { aspect: 16 / 9, hasPeople: true, still: false }).eye.z;
  assert.ok(Math.min(...seen) > eye, "siempre atrás de la cámara");
  for (const { x, z, route } of late) assert.ok(route.length === 0 && Math.abs(x) > 1.7 && z > eye && z < 9.2, `${x}, ${z}`);
  assert.ok(Math.abs([...late][0].x - [...late][1].x) > 3, "uno de cada lado");
  day.gather(true);
  assert.equal(inside(crowd).length, 17);
  assert.deepEqual(away(crowd), []);
});

test("quien todavía venía por el puente, o ni había salido del aro, también está en la foto de grupo", () => {
  const { crowd, day, run, state, shown } = party(15, 5);
  day.gather(false);
  run(20);
  day.receive(state({ registered: 20, entered: 18 }));
  run(1.5);
  assert.ok(crowd.only("arriving").length > 0 && inside(crowd).length === 15);
  day.gather(true);
  assert.equal(inside(crowd).length, 18);
  assert.equal(crowd.only("arriving").length, 0);
  assert.deepEqual(away(crowd), []);
  assert.equal(shown().entered, 18);
  run(12);
  assert.equal(inside(crowd).length, 18, "y nadie entra dos veces");
});

test("en un corte nadie está llegando, ni en el aire, ni dándose vuelta: ya miran todos para donde se abren los fuegos", () => {
  const { stage, crowd, day, run } = party(15);
  day.gather(false);
  run(1.2);
  assert.ok(away(crowd).length > 0, "todavía van caminando");
  stage.joy = 1;
  run(0.4);
  day.gather(true);
  const isSettled = ({ x, z, heading, lift, route }) => {
    const wanted = Math.atan2(stage.viewer.x - x, stage.viewer.z - z);
    return Math.cos(heading - wanted) > 0.99 && lift === 0 && route.length === 0;
  };
  assert.ok(inside(crowd).every(isSettled));
  // Y así se quedan hasta que llega el trueno.
  Object.assign(stage, { joy: 0, held: true });
  run(0.5, () => assert.ok(inside(crowd).every(isSettled)));
});

test("a quien se llamó al frente del sorteo justo antes también lo espera la ronda, y ahí se queda", () => {
  const { crowd, day, run, state } = party(15);
  run(1);
  day.receive(state({ raffle: { eligible: 15, frozen: true, winner: 7 } }));
  run(6);
  day.gather(true);
  run(14, () => assert.deepEqual(away(crowd), []));
  // Y si el sorteo cae en plena cuenta, no se llama a nadie.
  const other = party(15);
  other.day.gather(true);
  other.day.receive(other.state({ raffle: { eligible: 15, frozen: true, winner: 7 } }));
  other.run(14, () => assert.deepEqual(away(other.crowd), []));
});

test("si se corrige una entrada en plena cuenta, la ronda sigue hecha", () => {
  const { crowd, day, run, state } = party(15);
  day.gather(false);
  run(30);
  day.receive(state({ entered: 14 }));
  assert.equal(inside(crowd).length, 14);
  assert.deepEqual(away(crowd), []);
});

test("cuando vuelve la noche la vida sigue: entra quien esperaba en la puerta, y se vuelve a ir a buscar un café", () => {
  const { crowd, day, run, state } = party(15);
  day.gather(true);
  day.receive(state({ entered: 16 }));
  // Cruzar el puente le lleva entre 7 y 13 segundos, según a qué paso camine
  run(14);
  assert.equal(away(crowd).length, 1);
  day.scatter();
  day.scatter();
  day.receive(state({ entered: 16, handed: { food: 0, coffee: 2 } }));
  const cups = new Set();
  run(20, () => inside(crowd).filter(({ carrying }) => carrying === "cup").forEach((person) => cups.add(person)));
  assert.equal(cups.size, 2);
  assert.ok(inside(crowd).every(({ z }) => z < 8.7), "en la puerta no queda nadie");
});

test("la ronda se arma caminando si se la ve, y de una a oscuras, en un corte o con la pestaña escondida", () => {
  assert.equal(roundCall(null, "sky", false), "walk", "empieza el último minuto");
  assert.equal(roundCall("sky", "plaza", false), null, "y ahí se queda");
  assert.equal(roundCall("plaza", "sky", false), "atOnce", "a oscuras");
  assert.equal(roundCall("sky", "people", false), "atOnce", "en la foto de grupo");
  assert.equal(roundCall("people", "people", false), null);
  assert.equal(roundCall("people", "sky", false), null);
  for (const before of [null, "sky", "night"]) assert.equal(roundCall(before, "sky", true), "atOnce", "si nadie lo ve");
  for (const before of [null, "sky", "night"]) assert.equal(roundCall(before, "night", false), "scatter");
  assert.equal(roundCall("sky", null, true), "scatter", "volvieron atrás en el día repetido");
  assert.equal(roundCall("night", "plaza", false), "walk", "y otra vez para adelante");
});
