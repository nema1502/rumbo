// El camino de una credencial: qué lugares le tocan, en qué orden van y cuál la espera. Y el sendero: cada parada en su
// sitio del tablero, sin encimarse, y lo pintado hasta donde llegó la persona.
import assert from "node:assert/strict";
import { test } from "node:test";

const { STOP_IDS, pathOf, pathProgress, voteOf } = await import("../src/components/world/path/stops.ts");
const { BOARD_WIDTH, standingAfter, trackFor } = await import("../src/components/world/path/track.ts");

const benefit = (place, more = {}) => ({ id: `${place}-1`, name: place, kind: "other", station: null, state: "pendiente", redeemed: false, inDraw: false, place, ...more });
const used = (place, more = {}) => benefit(place, { redeemed: true, state: "canjeado", ...more });
const RAFFLE = benefit("raffle", { kind: "prize", state: "sorteo", inDraw: true });

/** Una hackatón con todo, para quien ya entró. */
const FULL = {
  checkedIn: true,
  benefits: [benefit("food"), benefit("coffee"), benefit("shirts"), RAFFLE],
  booths: { visited: 0, goal: 3 },
  team: { name: null },
  vote: { progress: "waiting" },
};
const vote = (progress) => ({ vote: { progress } });
const day = (more = {}) => ({ checkedIn: false, benefits: [], booths: null, team: null, vote: null, ...more });
const ids = (path) => path.stops.map(({ id }) => id);
const stateOf = (path, id) => path.stops.find((stop) => stop.id === id)?.state;

// ---------- Qué lugares ----------

test("el camino lleva solo los lugares que le tocan a esa credencial, en el orden del día", () => {
  assert.deepEqual(ids(pathOf(FULL)), [...STOP_IDS]);
  assert.deepEqual(ids(pathOf(day({ benefits: [benefit("coffee"), benefit("food")] }))), ["gate", "food", "coffee"]);
  assert.deepEqual(ids(pathOf(day())), ["gate"], "sin nada más, queda la puerta");
});

test("lo que no se entrega en ningún lugar de la isla no inventa una parada", () => {
  assert.deepEqual(ids(pathOf(day({ benefits: [benefit(null, { id: "sticker" })] }))), ["gate"]);
});

test("una copia guardada de antes, sin el lugar de cada cosa, arma el camino con lo que sabe", () => {
  const old = [
    { ...benefit("a", { kind: "lunch" }), place: undefined },
    { ...benefit("b", { kind: "merch" }), place: undefined },
    { ...benefit("c", { kind: "other" }), place: undefined },
  ];
  assert.deepEqual(ids(pathOf(day({ benefits: old }))), ["gate", "food", "shirts"]);
});

// ---------- En qué orden, y cuál sigue ----------

test("antes de entrar espera la puerta, y lo demás todavía no", () => {
  const path = pathOf({ ...FULL, checkedIn: false });
  assert.equal(path.next, "gate");
  assert.equal(path.walked, 0);
  assert.equal(stateOf(path, "food"), "idle");
  assert.equal(stateOf(path, "raffle"), "idle");
  assert.equal(stateOf(path, "teams"), "ready", "el equipo se arma desde antes");
});

test("lo que ya usó pasa adelante: el sendero pintado no tiene huecos", () => {
  const path = pathOf({ ...FULL, benefits: [benefit("food"), used("coffee"), benefit("shirts"), RAFFLE] });
  assert.deepEqual(ids(path).slice(0, 3), ["gate", "coffee", "food"]);
  assert.equal(path.walked, 2);
  assert.equal(path.next, "food");
  assert.equal(stateOf(path, "coffee"), "done");
});

test("con varias comidas, la parada se pinta con la primera y no se queda esperando la del segundo día", () => {
  const meals = [used("food", { id: "lunch-1" }), benefit("food", { id: "lunch-2" })];
  const path = pathOf({ ...FULL, benefits: [...meals, benefit("coffee")] });
  assert.equal(stateOf(path, "food"), "started");
  assert.equal(path.next, "coffee");
  const rest = pathOf(day({ checkedIn: true, benefits: [...meals, used("coffee")] }));
  assert.equal(rest.next, "food", "cuando no queda nada nuevo, vuelve a lo que le falta");
});

test("lo que pasa ahora va antes: una votación abierta y un premio que salió", () => {
  assert.equal(pathOf({ ...FULL, ...vote("open") }).next, "vote");
  const won = benefit("raffle", { kind: "prize", state: "ganado" });
  assert.equal(pathOf({ ...FULL, ...vote("open"), benefits: [benefit("food"), won] }).next, "raffle");
});

test("nadie vota sin haber entrado, y una votación que cerró no deja nada pendiente", () => {
  const outside = pathOf({ ...FULL, checkedIn: false, ...vote("open") });
  assert.equal(stateOf(outside, "vote"), "idle");
  assert.equal(outside.next, "gate");
  const closed = pathOf(day({ checkedIn: true, ...vote("closed") }));
  assert.equal(closed.next, null);
  assert.deepEqual(pathProgress(closed), { visited: 1, total: 1 });
  assert.equal(stateOf(pathOf(day({ checkedIn: true, ...vote("voted") })), "vote"), "done");
});

test("de las votaciones del evento cuenta la que todavía puede votar", () => {
  const ballots = [{ id: "a", status: "closed" }, { id: "b", status: "open" }, { id: "c", status: "open" }];
  const none = () => false;
  const only = (...some) => (id) => some.includes(id);
  assert.deepEqual(voteOf(ballots, none, none), { progress: "open", ballotId: "b" });
  assert.deepEqual(voteOf(ballots, only("b"), none), { progress: "open", ballotId: "c" });
  assert.deepEqual(voteOf(ballots, only("b", "c"), only("b", "c")), { progress: "voted" });
  assert.deepEqual(voteOf(ballots, only("b"), only("b", "c")), { progress: "elsewhere" }, "en la otra se anotó desde otro celular");
  assert.deepEqual(voteOf(ballots.slice(0, 1), none, none), { progress: "closed" });
  assert.equal(voteOf([], none, none), undefined, "si no hay ninguna, el camino se queda con lo que ya sabía");
});

test("estar en el sorteo no es una tarea: no se cuenta hasta que sale un premio", () => {
  const inDraw = pathOf(day({ checkedIn: true, benefits: [RAFFLE] }));
  assert.equal(stateOf(inDraw, "raffle"), "joined");
  assert.deepEqual(pathProgress(inDraw), { visited: 1, total: 1 });
  const delivered = pathOf(day({ checkedIn: true, benefits: [used("raffle", { kind: "prize", state: "entregado" })] }));
  assert.equal(stateOf(delivered, "raffle"), "done");
  assert.deepEqual(pathProgress(delivered), { visited: 2, total: 2 });
});

test("los stands se completan con la meta, y el premio de la ruta también se busca ahí", () => {
  const booths = (visited, benefits = []) => pathOf(day({ checkedIn: true, booths: { visited, goal: 3 }, benefits })).stops.find(({ id }) => id === "booths");
  assert.equal(booths(0).state, "ready");
  assert.equal(booths(1).state, "started");
  assert.equal(booths(5).state, "done", "los sellos de más no pasan de la meta");
  assert.equal(booths(3, [benefit("booths", { kind: "prize", state: "ganado" })]).state, "started");
  assert.equal(booths(3, [used("booths", { kind: "prize", state: "entregado" })]).state, "done");
});

// ---------- El sendero ----------

const COUNTS = Array.from({ length: STOP_IDS.length }, (_, i) => i + 1);

test("todas las paradas entran en el tablero y ninguna queda encima de otra", () => {
  for (const count of COUNTS) {
    const { stops, height } = trackFor(count);
    assert.equal(stops.length, count);
    for (const [i, a] of stops.entries()) {
      assert.ok(a.x >= 38 && a.x <= BOARD_WIDTH - 38 && a.y > 70 && a.y < height - 30, `${count}: la ${i + 1} se sale`);
      for (const b of stops.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= 80 || Math.abs(a.y - b.y) >= 100, `${count}: la ${i + 1} se encima`);
    }
  }
});

test("lo pintado crece con cada parada y nunca pasa del final", () => {
  for (const count of COUNTS) {
    const track = trackFor(count);
    let last = 0;
    for (let walked = 0; walked <= count; walked++) {
      const { reach } = standingAfter(track, walked);
      assert.ok(reach > last && reach <= track.length + 0.01, `${count}, con ${walked}`);
      if (walked > 0) assert.ok(reach > track.reach[walked - 1], "la persona ya pasó la última que visitó");
      if (walked < count) assert.ok(reach < track.reach[walked], "y todavía no llegó a la que sigue");
      last = reach;
    }
  }
});

/** Lo que mide un sendero, punto por punto, con las rectas y las curvas de su `d`. */
function measure(line) {
  let [x, y, total] = [0, 0, 0];
  for (const [, command, args] of line.matchAll(/([MHVA])([^MHVA]*)/g)) {
    const numbers = args.trim().split(/[\s,]+/).map(Number);
    if (command === "M") [x, y] = numbers;
    if (command === "H") (total += Math.abs(numbers[0] - x)), (x = numbers[0]);
    if (command === "V") (total += Math.abs(numbers[0] - y)), (y = numbers[0]);
    if (command === "A") (total += (Math.PI / 2) * numbers[0]), ([x, y] = numbers.slice(-2));
  }
  return total;
}

test("el largo que se usa para pintar es el del dibujo", () => {
  for (const count of COUNTS) {
    const { line, length } = trackFor(count);
    assert.ok(Math.abs(measure(line) - length) < 0.01, `${count}: ${measure(line)} y ${length}`);
  }
});
