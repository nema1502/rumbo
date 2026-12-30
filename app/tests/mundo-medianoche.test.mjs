// Los fuegos de la medianoche de fin de año (src/world/midnight-show.ts) y lo que la isla hace con ellos, sin placa de video: que
// ningún destello le haga mal a nadie, que el primer acto termine con el cielo limpio, que la cámara, la aguja y las luces
// vayan a tiempo, y que salte quien entró y nadie más.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/azar.mjs";

const show = await import("../src/world/midnight-show.ts");
const { FIREWORKS_SECONDS } = await import("../src/lib/medianoche.ts");
const { paintShow } = await import("../src/world/flat/fireworks.ts");
const { Day } = await import("../src/world/engine/day/day.ts");
const { Crowd } = await import("../src/world/engine/crowd/crowd.ts");
const { Rim } = await import("../src/world/engine/crowd/rim.ts");
const { Spots } = await import("../src/world/engine/crowd/spots.ts");
const { Bubbles } = await import("../src/world/engine/effects/bubbles.ts");
const { Timeline } = await import("../src/world/engine/kit/timeline.ts");
const { CameraRig } = await import("../src/world/engine/view/camera.ts");
const { Director } = await import("../src/world/engine/view/director.ts");
const { QUALITY_LEVELS } = await import("../src/world/engine/view/quality.ts");
const { setShare, streakShape } = await import("../src/world/engine/midnight/streaks.ts");

const { ACT_ONE_SECONDS, APART, DIGITS_AT, FLIGHTS, isInTheAir, JETS_AT, LAST_SPARK, PEOPLE, PHOTO_SECOND, SHOW } = show;

/** Los segundos entre dos, de a pasitos. */
const seconds = (from, until, step = 0.05) => Array.from({ length: Math.round((until - from) / step) + 1 }, (_, i) => from + i * step);

// ---------- Que no le haga mal a nadie ----------

test("nunca hay más de tres destellos en un segundo: cada uno espera al anterior", () => {
  const flashes = [...SHOW.map(({ at }) => at), ...DIGITS_AT].sort((a, b) => a - b);
  for (const [i, at] of flashes.entries()) {
    if (i > 0) assert.ok(at - flashes[i - 1] >= APART - 1e-9, `a los ${at} segundos`);
    assert.ok(flashes.filter((other) => other >= at && other < at + 1).length <= 3, `desde los ${at} segundos`);
  }
  // Los chorros del aro no suman ninguno: salen junto con un fuego.
  for (const at of JETS_AT) assert.ok(SHOW.some((burst) => burst.at === at), `${at}`);
});

/** Cuántas veces la luz sube y baja una décima, o más, en el segundo que sigue a cada momento. Es la cuenta de WCAG 2.3.1. */
function worstSecond(light, step) {
  const turns = [];
  let [low, high, isRising] = [light[0], light[0], null];
  light.forEach((value, i) => {
    low = Math.min(low, value);
    high = Math.max(high, value);
    if (isRising !== true && value - low >= 0.1) [isRising, high] = [turns.push(i) > 0, value];
    if (isRising !== false && high - value >= 0.1) [isRising, low] = [turns.push(i) < 0, value];
  });
  return Math.max(...turns.map((from) => Math.floor(turns.filter((at) => at >= from && at < from + 1 / step).length / 2)));
}

test("la luz que los fuegos le dan a la isla tampoco parpadea más de tres veces por segundo", () => {
  const step = 1 / 120;
  assert.ok(worstSecond(seconds(-1, 44, step).map(show.glowAt), step) <= 3);
  assert.equal(worstSecond(seconds(0, 4, step).map((at) => 0.5 + 0.5 * Math.sin(at * 2 * Math.PI * 5)), step), 5, "la cuenta sabe contar");
});

// ---------- La partitura ----------

test("el primer acto termina con el cielo limpio y el año escrito: ahí se corta el día repetido", () => {
  for (const burst of SHOW) assert.equal(isInTheAir(burst, ACT_ONE_SECONDS), false, `el de los ${burst.at} segundos`);
  assert.ok(ACT_ONE_SECONDS > DIGITS_AT.at(-1) + 5 && ACT_ONE_SECONDS > show.NEEDLE_LOCKS + 3);
  assert.ok(show.jetsAge(ACT_ONE_SECONDS) > show.JETS_LAST);
  assert.equal(show.cascadeAt(ACT_ONE_SECONDS), 0);
});

test("todo entra en los cuarenta segundos, y lo último que cae se apaga cuando se dice", () => {
  assert.equal(SHOW[0].at, 0, "a las doce en punto ya hay un fuego abierto");
  assert.ok(SHOW.every(({ at, rise }) => at - rise >= 0 && at < FIREWORKS_SECONDS));
  const last = Math.max(...SHOW.map(({ at, kind }) => at + FLIGHTS[kind].lasts));
  assert.ok(last <= LAST_SPARK && LAST_SPARK - last < 0.5, `${last}`);
});

test("la luz llega antes que el trueno: nadie salta ni tiembla nada hasta medio segundo después", () => {
  assert.deepEqual(show.THUMPS, [0.5, show.NEEDLE_LOCKS, 37.5]);
  for (const at of [0, 0.25, 0.49, 35, 36.9, 37, 37.49]) assert.equal(show.joyAt(at), 0, `${at}`);
  for (const at of [show.THUNDER, 34, 37 + show.THUNDER]) assert.equal(show.joyAt(at), 1, `${at}`);
  // El de las doce y el último se abren solos: durante ese medio segundo no hay otro fuego.
  for (const first of [0, 37]) assert.deepEqual(SHOW.filter(({ at }) => at >= first && at < first + show.THUNDER).map(({ size }) => size), [1]);
});

test("antes del último fuego se apaga todo y parece que terminó", () => {
  assert.equal(show.dimAt(34.3), 0);
  assert.ok(seconds(35.5, 36.95).every((at) => show.dimAt(at) === 1));
  assert.equal(show.dimAt(37), 0, "y ahí vuelve de golpe");
  assert.ok(seconds(0, 34).every((at) => show.dimAt(at) === 0));
  assert.ok(SHOW.every(({ at }) => at <= 34.3 || at >= 37), "sin ningún fuego nuevo en el medio");
  // Ya está todo a oscuras, y la última línea todavía no sale: ese rato es el que engaña.
  const last = SHOW.find(({ at }) => at === show.LAST_BURST);
  assert.ok(last.at - last.rise >= 35.99 && last.rise > 0.8, `sale a los ${last.at - last.rise}`);
});

test("las luces bajan una tanda por segundo en los últimos diez, y a las doce no queda ninguna", () => {
  assert.equal(show.lightsLeft(-11), 1);
  const left = Array.from({ length: 10 }, (_, i) => show.lightsLeft(-10 + i + 0.5));
  left.forEach((share, i) => assert.ok(Math.abs(share - (0.9 - i * 0.1)) < 1e-9, `${i}: ${share}`));
  assert.equal(show.lightsLeft(0), 0);
});

test("la aguja gira, frena y queda clavada en el norte", () => {
  assert.ok(show.needleTurns(0) >= 5);
  const turning = seconds(0, show.NEEDLE_LOCKS).map(show.needleTurns);
  turning.forEach((turns, i) => assert.ok(i === 0 || turns <= turning[i - 1], "no vuelve para atrás"));
  assert.ok(Math.abs(show.needleTurns(show.NEEDLE_LOCKS + 0.2)) < 0.04, "se pasa apenas");
  for (const at of seconds(show.NEEDLE_LOCKS + 4, 5000, 97)) assert.ok(Math.abs(show.needleTurns(at)) < 0.001, `${at}`);
});

test("la cámara va del cielo a la plaza, vuelve al cielo a oscuras, mira a la gente y termina en la noche", () => {
  const seen = (hasPeople) => seconds(-70, 60).map((at) => show.viewAt(at, hasPeople)).filter((view, i, all) => view !== all[i - 1]);
  assert.deepEqual(seen(true), [null, "sky", "plaza", "sky", "people", "sky", "cascade", "sky", "night"]);
  assert.deepEqual(seen(false), [null, "sky", "plaza", "sky", "cascade", "sky", "night"], "sin nadie adentro no hay a quién mirar de cerca");
  assert.equal(show.viewAt(-0.3, true), "sky", "el cambio de toma es a oscuras: no se ve");
  // Mientras se mira a la gente, en el cielo no se abre nada que alguien se pueda perder.
  assert.ok(SHOW.every(({ at }) => at < PEOPLE.from || at > PEOPLE.until));
});

test("con todo quieto se ve una foto: el año entero, fuegos abiertos, y después la noche dorada en su lugar", () => {
  assert.equal(show.stillSecond(-300), -300);
  assert.equal(show.stillSecond(-4), -10, "las luces no bajan de a golpes");
  assert.equal(show.stillSecond(0), PHOTO_SECOND);
  assert.equal(show.stillSecond(39.9), PHOTO_SECOND);
  assert.ok(show.stillSecond(40) > FIREWORKS_SECONDS + 5);
  assert.ok(PHOTO_SECOND > DIGITS_AT.at(-1) + 1);
  assert.ok(SHOW.filter((burst) => isInTheAir(burst, PHOTO_SECOND) && burst.at < PHOTO_SECOND - 0.3).length >= 3);
});

// ---------- El dibujo ----------

/** Un lienzo de mentira, que anota cuántos trazos se le piden y avisa si alguno no es un número. */
function fakeCanvas() {
  const canvas = { strokes: 0, clearRect() {}, beginPath() {}, setLineDash() {} };
  const point = (...numbers) => assert.ok(numbers.every(Number.isFinite), `${numbers}`);
  return Object.assign(canvas, { moveTo: point, lineTo: point, quadraticCurveTo: point, stroke: () => canvas.strokes++ });
}

test("la isla dibujada toca la misma partitura: los mismos fuegos, los chorros, la cascada, y después nada", () => {
  const stage = { width: 1280, height: 720, ring: { x: 640, y: 500, rx: 420, ry: 270 } };
  const strokes = (layer, since) => {
    const canvas = fakeCanvas();
    paintShow(canvas, layer, since, stage);
    return canvas.strokes;
  };
  for (const since of seconds(0, LAST_SPARK + 1, 0.13)) {
    assert.equal(strokes("sky", since), SHOW.filter((burst) => isInTheAir(burst, since)).length, `${since}`);
    const isFlowing = show.cascadeAt(since) > 0;
    assert.equal(strokes("ring", since), (show.jetsAge(since) < show.JETS_LAST ? 1 : 0) + (isFlowing ? 3 : 0), `${since}`);
  }
  assert.equal(strokes("sky", LAST_SPARK), 0);
});

// ---------- Las chispas ----------

test("una máquina lenta dibuja menos chispas, y cada una sigue entera", () => {
  const shape = streakShape(Array.from({ length: 50 }, (_, i) => [i, 0, 0, 0]), 7);
  assert.equal(shape.instanceCount, 350);
  const shares = QUALITY_LEVELS.map(({ sparks }) => sparks);
  assert.equal(shares[0], 1);
  shares.forEach((share, i) => assert.ok(i === 0 || share < shares[i - 1]));
  for (const share of shares) {
    setShare(shape, share);
    assert.equal(shape.instanceCount % 7, 0);
    assert.ok(shape.instanceCount >= 50 * share * 7 - 7 && shape.instanceCount <= 350);
  }
});

// ---------- La gente ----------

const STEP = 1 / 30;

/** Una plaza con esa gente adentro y esa otra esperando en el aro. */
function plaza(entered, waiting = 0) {
  const crowd = new Crowd();
  const timeline = new Timeline();
  const nothing = () => {};
  const stage = {
    crowd, timeline, rim: new Rim(crowd, timeline), spots: new Spots(), still: false, accent: "#f5c451", joy: 0, viewer: { x: 24, z: 55 },
    has: () => false, clearLanterns: nothing, raiseLanterns: nothing, openVote: nothing, milestone: nothing, welcome: nothing,
  };
  stage.spots.survey(({ x, z }) => Math.hypot(x, z) < 9);
  const state = { registered: entered + waiting, entered, handed: {}, stamps: 0, sponsor: null, vote: null, raffle: null, ended: false };
  const day = new Day(stage, state, { onNews: nothing, onShown: nothing });
  const run = (time, onStep = nothing) => {
    for (let at = 0; at < time; at += STEP) {
      day.step(STEP, STEP);
      timeline.advance(STEP);
      stage.rim.step(STEP, stage.joy > 0);
      crowd.step(STEP, () => 0);
      onStep();
    }
  };
  return { stage, crowd, day, run };
}

const away = ({ x, z }) => Math.hypot(x, z);

test("falta un minuto: quien está adentro va a la plaza y se para en ronda, alrededor de la brújula", () => {
  for (const people of [1, 2, 15, 60, 102]) {
    const { crowd, day, run } = plaza(people);
    day.gather(false);
    run(25);
    const round = crowd.only("inside");
    assert.equal(round.length, people);
    for (const person of round) {
      // El camino de la puerta queda libre: con mucha gente, a quien le tocaba ahí le toca un poco más afuera.
      assert.ok(away(person) > 1.1 && away(person) < 6.2, `${people}: a ${away(person)} del centro`);
      assert.deepEqual(person.route, []);
    }
    const apart = round.flatMap((a, i) => round.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z)));
    assert.ok(Math.min(Infinity, ...apart) > 0.3, `${people}: nadie encima de nadie`);
  }
});

test("quien abre la pantalla a las doce ya encuentra la ronda hecha, y sin nadie adentro no pasa nada", () => {
  const { crowd, day } = plaza(12);
  day.gather(true);
  for (const person of crowd.only("inside")) assert.ok(away(person) > 2 && away(person) < 5 && person.route.length === 0);
  const empty = plaza(0, 5);
  empty.day.gather(false);
  empty.stage.joy = 1;
  empty.run(5);
  assert.equal(empty.crowd.only("inside").length, 0);
});

test("a oscuras termina de entrar quien venía por el puente: a las doce están todos juntos", () => {
  const { crowd, day, run } = plaza(10, 5);
  day.receive({ registered: 15, entered: 14, handed: {}, stamps: 0, sponsor: null, vote: null, raffle: null, ended: false });
  run(3.4);
  assert.ok(crowd.only("arriving").length > 0, "todavía vienen");
  day.gather(true);
  const inside = crowd.only("inside");
  assert.equal(inside.length, 14);
  assert.ok(inside.every((person) => person.hasPass && person.gear === 0 && person.route.length === 0 && away(person) < 6));
  run(8);
  assert.equal(crowd.only("inside").length, 14, "y nadie entra dos veces");
});

test("en la cuenta y en los fuegos no sale ningún globo sobre la gente: ni el tilde verde de quien entra ni el vaso de quien brinda", (t) => {
  const context = new Proxy({}, { get: () => () => undefined, set: () => true });
  Object.assign(globalThis, { Path2D: class {}, document: { createElement: () => ({ getContext: () => context }) } });
  t.after(() => ["Path2D", "document"].forEach((name) => delete globalThis[name]));
  const { crowd } = plaza(5);
  const bubbles = new Bubbles();
  const seen = () => bubbles.objects.filter(({ visible }) => visible).length;
  for (const person of crowd.people) bubbles.show(person, { icon: "check", background: "#3ddbb0", ink: "#0f1c2e", seconds: 2 });
  bubbles.step(0.1);
  assert.equal(seen(), 5);
  bubbles.hidden = true;
  bubbles.step(0.1);
  bubbles.show(crowd.people[0], { icon: "coffee", background: "#ffffff", ink: "#ac390b", seconds: 9 });
  bubbles.step(0.1);
  assert.equal(seen(), 0);
  bubbles.step(2);
  bubbles.hidden = false;
  bubbles.step(0.1);
  assert.equal(seen(), 1, "después salen como siempre, y los viejos no vuelven");
});

test("a las doce salta toda la gente que entró, y nadie más: en el aro se espera", () => {
  const { stage, crowd, run } = plaza(15, 8);
  stage.joy = show.joyAt(show.THUNDER);
  const [jumped, raised] = [new Set(), new Set()];
  run(4, () => {
    for (const person of crowd.people) {
      // Quien está en silla de ruedas se sacude en el asiento.
      if (person.lift > 0 || (person.look.wheelchair && person.squash.velocity !== 0)) jumped.add(person);
      if (person.cheering > 0) raised.add(person);
    }
  });
  assert.deepEqual([...jumped].map(({ role }) => role), Array(15).fill("inside"));
  assert.deepEqual([...raised].map(({ role }) => role), Array(15).fill("inside"), "con los brazos arriba");
  assert.ok(crowd.only("waiting").every(({ cheering, lift }) => cheering === 0 && lift === 0));
  assert.equal(show.joyAt(-0.1), 0);
  assert.equal(show.joyAt(FIREWORKS_SECONDS + 3), 0, "y después la noche sigue como siempre");
});

test("con movimiento reducido nadie salta ni camina: la ronda está hecha y los brazos, arriba", () => {
  const { stage, crowd, day, run } = plaza(9);
  stage.still = true;
  day.gather(false);
  stage.joy = 1;
  run(1, () => crowd.only("inside").forEach((person) => assert.deepEqual([person.lift, person.route.length], [0, 0])));
  assert.ok(crowd.only("inside").every((person) => person.cheering > 0 && away(person) < 5));
});

// ---------- La cámara ----------

test("durante la cuenta y los fuegos la cámara es de la medianoche: ni el paseo, ni un toque, ni una votación la mueven", () => {
  const rig = new CameraRig();
  const closeUps = [];
  const director = new Director(rig, "live", (place) => closeUps.push(place));
  const land = () => {
    rig.step(0, true);
    return rig.viewpoint;
  };
  director.resize(1920, 1080);
  const usual = land();
  director.watchMidnight("sky");
  const sky = land();
  assert.ok(sky.tilt < usual.tilt - 0.2, "más de costado, para que entre el cielo");
  director.visit("gate");
  director.showResults(true);
  assert.deepEqual(land(), sky);
  for (let time = 0; time < 120; time += 0.1) director.step(0.1, false, () => true);
  assert.ok(Math.abs(land().tilt - sky.tilt) < 1e-9, "el paseo espera");
  director.showResults(false);
  director.watchMidnight("night");
  assert.ok(land().tilt > sky.tilt + 0.2, "la noche dorada se mira como cualquier otra");
  assert.ok(closeUps.every((place) => place === null));
  director.visit("gate");
  assert.notDeepEqual(land(), sky);
});
