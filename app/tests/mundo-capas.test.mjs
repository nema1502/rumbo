// Las capas de la medianoche de fin de año (src/world/engine/midnight/capes.ts) y la ronda (day/round.ts), sin placa de video: que la
// lleve quien entró y nadie más, que con el trueno se levante primero el hombro y después el ruedo, que caiga, que quien llegó primero
// espere adelante, y que en cualquier otra noche la gente sea la de siempre.
import assert from "node:assert/strict";
import { test } from "node:test";
import { sameLuck } from "./lib/azar.mjs";

const { Capes } = await import("../src/world/engine/midnight/capes.ts");
const { Crowd } = await import("../src/world/engine/crowd/crowd.ts");
const { Figures } = await import("../src/world/engine/crowd/figures.ts");
const { createPerson, hop } = await import("../src/world/engine/crowd/person.ts");
const { poseOf } = await import("../src/world/engine/crowd/pose.ts");
const { randomLook } = await import("../src/world/engine/crowd/wardrobe.ts");
const { Day } = await import("../src/world/engine/day/day.ts");
const { roundOf, ROUND_LIMIT } = await import("../src/world/engine/day/round.ts");
const { Rim } = await import("../src/world/engine/crowd/rim.ts");
const { Spots } = await import("../src/world/engine/crowd/spots.ts");
const { Materials } = await import("../src/world/engine/kit/materials.ts");
const { Timeline } = await import("../src/world/engine/kit/timeline.ts");
const { THUNDER } = await import("../src/world/midnight-show.ts");

const FRAME = 1 / 60;
const LOOK = { ...randomLook(), wheelchair: false, skirt: false, backpack: "#8F5B3A", height: 1, girth: 1, top: "#0E8A72" };

/** Gente parada en la plaza de espaldas a nosotros, vestida para esa noche. `at` la lleva a un segundo. */
function party(roles = ["inside"], from = -40) {
  const materials = new Materials();
  const figures = new Figures(materials, []);
  const crowd = new Crowd();
  const people = roles.map((role, i) => crowd.add(createPerson(role, { ...LOOK }, { x: i, y: 0.6, z: 4, heading: Math.PI })));
  const capes = new Capes(materials.edge);
  figures.wrap = capes;
  let now = from;
  const step = () => {
    now += FRAME;
    capes.step(now, 1);
    crowd.step(FRAME, () => 0.6);
    figures.draw(crowd, now, false);
  };
  const at = (second) => {
    while (now < second - FRAME / 2) step();
  };
  /** Cuánto se levantó cada nudo hacia atrás, del hombro al ruedo. En la espalda de quien mira para el fondo, atrás es -z. */
  const lifted = (i = 0) => [1, 2, 3, 4].map((knot) => -capes.mesh.geometry.getAttribute(`bend${knot}`).getZ(i));
  return { figures, crowd, people, capes, at, step, lifted, torso: figures.objects.find(({ castShadow }) => castShadow) };
}

// ---------- Quién la lleva ----------

test("la lleva quien entró y nadie más: ni quien espera, ni quien viene por el puente, ni quien atiende", () => {
  const { capes, at } = party(["inside", "waiting", "arriving", "crew", "inside"]);
  at(-31);
  assert.equal(capes.mesh.visible, false, "antes de que baje la cámara, nadie");
  at(-28);
  assert.equal(capes.mesh.count, 2);
});

test("en cualquier otra noche no hay capas, y la gente se dibuja igual que siempre", () => {
  const { figures, crowd, at } = party();
  const usual = () => {
    figures.draw(crowd, 0, true);
    return figures.objects.map((part) => [part.count, ...part.instanceMatrix.array.slice(0, 32)]);
  };
  figures.wrap = null;
  const before = usual();
  const plain = new Figures(new Materials(), []);
  plain.draw(crowd, 0, true);
  assert.deepEqual(before, plain.objects.map((part) => [part.count, ...part.instanceMatrix.array.slice(0, 32)]));
  at(-20);
  assert.equal(crowd.people[0].raised, 0, "y nadie levanta los brazos");
});

test("con capa nadie es un muñequito: el cuerpo se estira, la cabeza se achica y la mochila queda abajo", () => {
  const { figures, crowd, torso, at } = party();
  const count = () => figures.objects.reduce((sum, { count }) => sum + count, 0);
  figures.wrap = null;
  figures.draw(crowd, 0, true);
  const [tall, pieces] = [torso.instanceMatrix.array[5], count()];
  const dressed = party();
  dressed.at(-20);
  assert.ok(dressed.torso.instanceMatrix.array[5] > tall * 1.2);
  assert.equal(dressed.figures.objects.reduce((sum, { count }) => sum + count, 0), pieces - 1, "la mochila no se dibuja");
  at(-20);
});

test("el forro es del color de la ropa de cada quien", () => {
  const { capes, people, at } = party(["inside", "inside"]);
  people[1].look.top = "#F5C451";
  at(-20);
  const lining = capes.mesh.geometry.getAttribute("lining");
  assert.ok(lining.getY(0) > lining.getX(0) * 3, "verde");
  assert.ok(lining.getX(1) > lining.getZ(1) * 3, "amarillo");
});

// ---------- Cómo vuela ----------

test("a oscuras no se mueve ni el aire; con el trueno se levanta primero el hombro y después el ruedo", () => {
  const { at, step, lifted } = party();
  at(THUNDER - 0.01);
  assert.ok(lifted().every((lift) => Math.abs(lift) < 0.12), `${lifted()}`);
  const peaks = [0, 0, 0, 0];
  const when = [0, 0, 0, 0];
  for (let i = 0; i < 60; i++) {
    step();
    lifted().forEach((lift, knot) => {
      if (lift > peaks[knot]) [peaks[knot], when[knot]] = [lift, i * FRAME];
    });
  }
  assert.ok(peaks.every((peak) => peak > 1.2 && peak < 2.3), `vuela, y no queda acostada: ${peaks.map((peak) => peak.toFixed(2))}`);
  assert.ok(when.every((at, i) => i === 0 || at > when[i - 1]), `cada nudo después del de arriba: ${when}`);
  assert.ok(when[3] - when[0] > 0.06 && when[3] - when[0] < 0.3, "ese atraso es lo que le da peso");
  at(4.5);
  assert.ok(lifted().every((lift) => Math.abs(lift) < 0.7), "y después cae");
});

test("cuando alguien salta, la capa lo sigue: se pega al subir y se abre al caer", () => {
  const { at, step, people, capes } = party(["inside"], -20);
  at(-15);
  const upward = () => capes.mesh.geometry.getAttribute("bend1").getY(0);
  hop(people[0], 5);
  let [lowest, highest] = [0, 0];
  for (let i = 0; i < 40; i++) {
    step();
    [lowest, highest] = [Math.min(lowest, upward()), Math.max(highest, upward())];
  }
  // A uno estaría acostada en el aire: con la cámara a la altura de la cintura parece un tutú.
  assert.ok(lowest < -0.4 && highest > 0.5 && highest < 0.8, `${lowest.toFixed(2)} y ${highest.toFixed(2)}`);
});

test("con capa los brazos en alto se abren en V; sin ella, como siempre", () => {
  /** Cuánto se abre cada brazo por cada tanto que sube. */
  const armsAt = (second) => {
    // La misma persona las dos veces: lo que cambia es la capa
    sameLuck();
    const { figures, crowd, people, at } = party();
    at(second);
    people[0].raised = 1;
    figures.draw(crowd, 0, false);
    // Son las piezas que van de a dos por persona. El segundo eje de su matriz es para dónde apunta el brazo.
    const { array } = figures.objects.find(({ count, instanceMatrix }) => count === 2 && instanceMatrix.count > 600).instanceMatrix;
    return [0, 16].map((arm) => Math.abs(array[arm + 4] / array[arm + 5]));
  };
  const [usual, wide] = [armsAt(-35), armsAt(-20)];
  wide.forEach((open, i) => assert.ok(open > usual[i] * 1.5, `${open.toFixed(2)} contra ${usual[i].toFixed(2)}`));
});

test("con movimiento reducido también la llevan, quieta: el reloj salta y no corre", () => {
  const { figures, crowd, capes } = party(["inside"], -20);
  for (const second of [-20, -10, -10, -10]) capes.step(second, 1);
  figures.draw(crowd, 0, true);
  const bends = () => capes.mesh.geometry.getAttribute("bend4").array.slice(0, 4);
  const first = bends();
  assert.equal(capes.mesh.count, 1);
  assert.equal(capes.mesh.geometry.getAttribute("bend2").getW(0), 1);
  for (let i = 0; i < 5; i++) capes.step(-10, 1);
  figures.draw(crowd, 0, true);
  assert.deepEqual(bends(), first);
});

test("quien abre la pantalla tarde, o vuelve atrás en el día repetido, encuentra la tela quieta y puesta", () => {
  const { capes, lifted, step } = party(["inside"], 11);
  step();
  assert.equal(capes.mesh.geometry.getAttribute("bend2").getW(0), 1, "entera desde el primer cuadro");
  const still = lifted();
  step();
  lifted().forEach((lift, i) => assert.ok(Math.abs(lift - still[i]) < 0.02, "sin un tirón"));
  capes.step(1, 1);
  assert.ok(lifted().every(Number.isFinite));
});

// ---------- La ronda ----------

const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("la ronda: los dos primeros lugares adelante, los demás de a dos en el arco que queda, y nadie encima de nadie", () => {
  for (const people of [0, 1, 2, 3, 10, 15, 20, 36, 60, 102]) {
    const seats = roundOf(people);
    assert.equal(seats.length, Math.min(people, ROUND_LIMIT));
    for (const [i, { x, z, beside }] of seats.entries()) {
      assert.ok(Math.hypot(x, z) > 2.2 && Math.hypot(x, z) < 4.6, `${people}: ${x}, ${z}`);
      if (beside !== null) assert.deepEqual([seats[beside].beside, seats[beside].z], [i, z], "hombro con hombro");
      if (i < 2) assert.ok(z > 4 && Math.abs(x) < 0.6);
      else assert.ok(Math.abs(Math.atan2(x, z)) > 0.6, "adelante no se les para nadie al lado");
    }
    const exact = seats.filter(({ isExact }) => isExact);
    for (const [i, seat] of exact.entries()) for (const other of exact.slice(i + 1)) assert.ok(apart(seat, other) > 0.55, `${people}`);
  }
  // Desde la cámara, que está a 8,6, los dos de adelante tapan lo que queda justo atrás de ellos: ahí no se para nadie.
  for (let people = 3; people <= 26; people++) {
    for (const { x, z } of roundOf(people).slice(2)) assert.ok(z > 0 || Math.abs((x - 0.2) / (8.6 - z)) > 0.16, `${people}: a la vista`);
  }
  assert.equal(roundOf(1)[0].beside, null);
  assert.equal(roundOf(3)[2].beside, null, "quien quedó sin pareja está sola, y no abraza el aire");
});

/** Una plaza con esa gente adentro. */
function plaza(entered) {
  const crowd = new Crowd();
  const timeline = new Timeline();
  const nothing = () => {};
  const stage = {
    crowd, timeline, rim: new Rim(crowd, timeline), spots: new Spots(), still: false, accent: "#f5c451", joy: 0, posing: false, held: false, viewer: { x: 0, z: -60 },
    has: () => false, clearLanterns: nothing, raiseLanterns: nothing, openVote: nothing, milestone: nothing, welcome: nothing, serve: nothing,
  };
  stage.spots.survey(({ x, z }) => Math.hypot(x, z) < 9);
  const state = { registered: entered, entered, handed: { coffee: entered }, stamps: 0, sponsor: null, vote: null, raffle: null, ended: false };
  const day = new Day(stage, state, { onNews: nothing, onShown: nothing });
  // El vestuario sale de un sorteo: en silla de ruedas nadie abraza ni salta, y acá se mira eso.
  for (const { look } of crowd.people) look.wheelchair = false;
  const run = (time) => {
    for (let at = 0; at < time; at += 1 / 30) {
      day.step(1 / 30, 1 / 30);
      timeline.advance(1 / 30);
      crowd.step(1 / 30, () => 0);
    }
  };
  return { stage, crowd, day, run };
}

/** Cuánto se abre cada brazo hacia su costado, y cuánto sube. */
const arms = (person) => poseOf(person, 0, false).arms.map(({ swing, spread }) => ({ swing, spread: Math.abs(spread) }));

test("quien llegó primero espera adelante, abrazando a quien llegó segundo, y los dos dejaron el vaso", () => {
  const { crowd, day, run } = plaza(15);
  assert.ok(crowd.only("inside").some(({ carrying }) => carrying === "cup"));
  day.gather(false);
  run(25);
  const front = crowd.only("inside").filter(({ x, z }) => z > 3.8 && Math.abs(x) < 0.8);
  assert.deepEqual(front.map(({ entry }) => entry).sort(), [0, 1]);
  assert.ok(crowd.only("inside").every(({ carrying }) => carrying === null));
  assert.ok(front[0].mate === front[1] && front[1].mate === front[0]);
  for (const person of front) assert.equal(arms(person).filter(({ spread }) => spread > 1.5).length, 1, "un brazo sobre los hombros del otro");
});

test("en la foto de grupo nadie salta: los pies en el piso, un brazo arriba y el otro en el abrazo", () => {
  const { stage, crowd, day, run } = plaza(15);
  day.gather(true);
  Object.assign(stage, { joy: 1, posing: true });
  run(1.5);
  const people = crowd.only("inside");
  assert.ok(people.every(({ lift, raised }) => lift === 0 && raised > 0.95));
  const [first] = people.filter(({ entry }) => entry === 0);
  const [hug, up] = arms(first).sort((a, b) => b.spread - a.spread);
  assert.ok(hug.spread > 1.8 && up.swing < -2.5, JSON.stringify(arms(first)));
});

test("cuando parece que terminó, cada quien baja los brazos a su tiempo, y en un rato no queda ninguno arriba", () => {
  const { stage, crowd, day, run } = plaza(15);
  day.gather(true);
  stage.joy = 1;
  run(4);
  const up = () => crowd.only("inside").filter(({ raised }) => raised > 0.1).length;
  assert.equal(up(), 15);
  Object.assign(stage, { joy: 0, held: true });
  // Cada quien tarda lo suyo, y ese rato es al azar: se mira cuántos quedan cada décima de segundo
  const left = Array.from({ length: 9 }, () => (run(0.1), up()));
  assert.ok(left.every((many, i) => many <= (left[i - 1] ?? 15)), `nadie los vuelve a subir: ${left}`);
  assert.ok(new Set(left).size >= 4, `de a poco: ${left}`);
  assert.equal(left.at(-1), 0);
});

test("mientras se espera el trueno nadie se mueve", () => {
  const { stage, crowd, day, run } = plaza(40);
  day.gather(true);
  run(1);
  stage.held = true;
  run(20);
  assert.ok(crowd.only("inside").every(({ lift, waving }) => lift === 0 && waving === 0));
});
