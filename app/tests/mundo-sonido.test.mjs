// El sonido de la pared en la medianoche (src/world/sound): que la luz llegue siempre antes que el trueno, que los dos silencios sean
// silencios, que ningún golpe suene dos veces igual, que nada quede colgado si se pausa o se salta el día, y que quien pidió menos
// movimiento no oiga ninguna explosión. Se prueba sin navegador: los sonidos son cuentas, y la mesa toca en un contexto de mentira.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { afterEach, beforeEach, mock, test } from "node:test";
import "./lib/azar.mjs";

const show = await import("../src/world/midnight-show.ts");
const { AIR, farAt, FROM_ABOVE, HAS_SKY_SHOT, OPENING_SOUNDS, personSound, SEEN_FROM, SILENCES, SOUNDS_UNTIL, soundsOf, thunderOf, TOLLS_AT, TOUCH, WOODS } = await import("../src/world/sound/score.ts");
const { finishNow, makeRoom, RATE, startSound } = await import("../src/world/sound/kit.ts");
const { WallPlayer } = await import("../src/world/sound/player.ts");

const SCORE = soundsOf();
const of = (kind, from = -Infinity, until = Infinity) => SCORE.filter((sound) => sound.kind === kind && sound.at >= from && sound.at < until);
const isNear = (value, expected, margin, what) => assert.ok(Math.abs(value - expected) <= margin, `${what ?? ""} ${value}, y no ${expected}`);

// ---------- La partitura ----------

test("cada fuego tiene su trueno, y llega después de su luz: más tarde cuanto más grande y más lejos", () => {
  const booms = of("boom").map(({ at }) => at);
  assert.equal(booms.length, show.SHOW.length);
  for (const burst of show.SHOW) {
    const late = thunderOf(burst) - burst.at;
    assert.ok(late >= 0.2 && late <= 0.9, `el de los ${burst.at} segundos llega a los ${late}`);
    assert.ok(booms.some((at) => Math.abs(at - burst.at - late) < 1e-9), `${burst.at}`);
  }
  // Los dos grandes van con el temblor de la isla.
  for (const at of [show.THUMPS[0], show.THUMPS[2]]) assert.ok(booms.some((boom) => Math.abs(boom - at) < 1e-9), `${at}`);
  assert.equal(of("lock")[0].at, show.THUMPS[1], "y el del medio es la aguja que se clava");
});

test("antes de los dos fuegos grandes no empieza nada, y los silencios terminan con su trueno", () => {
  assert.deepEqual(SILENCES, [{ from: -0.5, until: 0.5 }, { from: 37, until: 37.5 }]);
  for (const { from, until } of SILENCES) {
    assert.deepEqual(SCORE.filter(({ at }) => at >= from && at < until), []);
    assert.ok(SCORE.some(({ at, kind }) => at === until && kind === "boom"));
  }
});

test("lo más fuerte de la noche son los dos truenos grandes, y mientras se mira a la gente queda la campana sola", () => {
  const loudest = Math.max(...SCORE.map(({ gain }) => gain));
  assert.deepEqual(SCORE.filter(({ gain }) => gain === loudest).map(({ at }) => at), [0.5, 37.5]);
  const close = SCORE.filter(({ at }) => at >= show.PEOPLE.from && at < show.PEOPLE.until);
  assert.deepEqual(close.map(({ kind, at }) => [kind, at]), [["bell", 9.5], ["bell", 12.5]]);
  assert.ok(close.every(({ gain }) => gain <= loudest - 15), "se tiene que oír la sala");
});

test("la cuenta: una llave de luz por número, cada una más fuerte y en una sala más grande, y el último latido es uno solo", () => {
  const switches = of("switch");
  assert.equal(switches.length, 10);
  switches.forEach(({ at, gain, size, room }, i) => {
    isNear(at, -10 + i + 0.09, 1e-9, "llave");
    if (i > 0) assert.ok(gain > switches[i - 1].gain && size > switches[i - 1].size && room > switches[i - 1].room);
  });
  const beats = Array.from({ length: 10 }, (_, i) => of("heart", i - 10, i - 9).length);
  assert.deepEqual(beats, [2, 2, 2, 2, 2, 2, 2, 4, 4, 1]);
  assert.ok(AIR.until < -10, "el aire de afuera se cortó antes");
});

test("el último minuto: tres copas, y un tic por foco que da la vuelta con él", async () => {
  assert.deepEqual(of("glass").map(({ at }) => Math.round(at * 100) / 100), [-599.4, -300, -299.7, -60, -59.7, -59.38]);
  const lamps = of("lamp");
  assert.deepEqual(lamps.map(({ at }) => at), Array.from({ length: 50 }, (_, i) => i - 60));
  assert.ok(lamps.some(({ pan }) => pan > 0.5) && lamps.some(({ pan }) => pan < -0.5));
  const { LIVE_TURN } = await import("../src/world/engine/view/shots.ts");
  assert.equal(SEEN_FROM, LIVE_TURN, "se oyen desde donde se los mira");
});

test("mientras la cámara mira la aguja desde el cielo suena como una ruleta que frena y todo lo demás se ahoga; donde no sube, los fuegos se oyen encima", () => {
  const [close, above] = [false, true].map((goesUp) => soundsOf(false, goesUp).filter(({ at }) => at > 5.4 && at < 9));
  assert.ok(close.every(({ kind }) => kind !== "ratchet"));
  const booms = (list) => list.filter(({ kind }) => kind === "boom");
  assert.equal(booms(close).length, booms(above).length);
  booms(above).forEach(({ gain, clear }, i) => assert.ok(gain <= booms(close)[i].gain - 14 && clear === 900));
  const teeth = above.filter(({ kind }) => kind === "ratchet").map(({ at }) => at);
  assert.equal(teeth.length, 8);
  teeth.forEach((at, i) => {
    isNear((show.needleTurns(at) * 24) % 1 > 0.5 ? 1 - ((show.needleTurns(at) * 24) % 1) : (show.needleTurns(at) * 24) % 1, 0, 1e-6, "un diente");
    if (i > 1) assert.ok(at - teeth[i - 1] > teeth[i - 1] - teeth[i - 2]);
  });
  assert.ok(show.NEEDLE_LOCKS - teeth.at(-1) > 1);
  // Lo demás son los mismos sonidos, no copias: si se pasa de una partitura a la otra, lo que ya estaba agendado no suena dos veces
  const [alone, together] = [soundsOf(false, false), soundsOf(false, true)];
  assert.ok(alone.filter(({ at }) => at < FROM_ABOVE.from || at >= FROM_ABOVE.until).every((sound) => together.includes(sound)));
});

const RAIL = new URL("../src/world/engine/view/rail.ts", import.meta.url);
test("se oye desde donde se mira: el sonido se ahoga en los mismos segundos en que la cámara está en el cielo, y el aire se corta al cruzar la puerta", { skip: !existsSync(RAIL) && "falta el riel de la cámara" }, async () => {
  const { railAt } = await import(RAIL);
  const { PLACES } = await import("../src/world/places.ts");
  const viewAt = (since, hasPeople = true) => railAt(since, { aspect: 16 / 9, hasPeople, still: false });
  for (let since = 0; since < 43; since += 0.05) {
    const isAbove = viewAt(since)?.isAbove === true;
    assert.equal(isAbove, HAS_SKY_SHOT && since >= FROM_ABOVE.from && since < FROM_ABOVE.until, `a los ${since.toFixed(2)}`);
  }
  assert.equal(viewAt(6, false), null, "sin nadie adentro no sube");
  isNear(viewAt(AIR.until).eye.z, PLACES.gate.distance, 0.4, "la puerta");
});

test("son doce campanadas, una cada tres segundos, y la última queda en el falso final", () => {
  assert.equal(TOLLS_AT.length, 12);
  assert.deepEqual(of("bell").map(({ at }) => at), TOLLS_AT);
  assert.ok(TOLLS_AT.every((at, i) => i === 0 || at - TOLLS_AT[i - 1] === 3));
  assert.ok(show.dimAt(TOLLS_AT.at(-1) + 1.5) > 0);
});

test("en el segundo acto los fuegos se van lejos y vuelven para el final", () => {
  for (const since of [0, 9, 14.4, 30.4, 37]) assert.equal(farAt(since), 0, `${since}`);
  assert.equal(farAt(24), 1);
  const [close, away] = [of("boom", 31, 34), of("boom", 23, 28)];
  assert.ok(Math.max(...away.map(({ gain }) => gain)) < Math.min(...close.map(({ gain }) => gain)) - 8);
  assert.ok(away.every(({ clear }) => clear <= 900) && close.every(({ clear }) => clear === Infinity));
});

test("desde la última chispa la pared se calla", () => {
  assert.ok(SCORE.every(({ at }) => at < 40));
  for (const { at, kind, turn, rate } of SCORE.filter((sound) => sound.at > 30)) {
    assert.ok(at + finishNow(startSound(kind, turn))[0].length / RATE / rate <= SOUNDS_UNTIL + 0.2, `${kind} de los ${at}`);
  }
});

test("lo que dura, dura lo mismo que lo que se ve: el aire hasta la puerta, la mecha de cada cifra y la cascada", () => {
  const secondsOf = (kind) => finishNow(startSound(kind, 0))[0].length / RATE;
  isNear(of("air")[0].at + secondsOf("air"), AIR.until, 1e-3, "aire");
  assert.deepEqual(of("fuse").map(({ at }) => at), show.DIGITS_AT);
  const [cascade] = of("hiss");
  assert.ok(show.cascadeAt(cascade.at) === 0 && show.cascadeAt(cascade.at + 0.1) > 0);
  const [whistle] = of("whistle");
  isNear(whistle.at + secondsOf("whistle"), SILENCES[1].from, 0.05, "el silbido del último cohete se pierde solo, y no lo corta el silencio");
  const ends = cascade.at + secondsOf("hiss");
  assert.ok(show.cascadeAt(ends) === 0 && show.cascadeAt(ends - 0.1) > 0);
});

test("el mismo segundo da siempre la misma lista, y nada depende de cuándo se pregunta", async () => {
  assert.deepEqual(soundsOf(), SCORE);
  const again = await import("../src/world/sound/score.ts?otra-vez");
  assert.deepEqual(again.soundsOf(), SCORE);
  assert.ok(SCORE.every(({ at }, i) => i === 0 || at >= SCORE[i - 1].at), "en orden");
});

test("con movimiento reducido suenan las copas y las campanadas, y ningún trueno", () => {
  const quiet = soundsOf(true);
  assert.deepEqual([...new Set(quiet.map(({ kind }) => kind))].sort(), ["bell", "glass"]);
  assert.equal(quiet.length, 6 + 12);
});

// ---------- Los sonidos ----------

test("cada sonido es un sonido: con su pico justo, sin saltos en las puntas, y siempre el mismo", () => {
  const known = new Map();
  for (const { kind, turn } of [...SCORE, ...OPENING_SOUNDS, TOUCH, personSound(1), personSound(7)]) known.set(`${kind} ${turn}`, [kind, turn]);
  for (const [name, [kind, turn]] of known) {
    const sides = finishNow(startSound(kind, turn));
    const peak = Math.max(...sides.map((side) => side.reduce((most, value) => Math.max(most, Math.abs(value)), 0)));
    // El aire es más fuerte justo cuando se corta.
    assert.ok(peak <= 1.0001 && peak > (kind === "air" ? 0.9 : 0.9999), `${name}: ${peak}`);
    for (const side of sides) {
      assert.ok(side.every(Number.isFinite), name);
      assert.ok(Math.abs(side[0]) < 0.02 && Math.abs(side.at(-1)) < 1e-3, `${name}: empieza en ${side[0]} y termina en ${side.at(-1)}`);
    }
    if (kind !== "boom" && kind !== "air") assert.deepEqual(finishNow(startSound(kind, turn)), sides, name);
  }
});

test("ningún golpe suena dos veces igual: diez llaves de luz, doce campanadas, y un trueno que vuelve va siempre a otra velocidad", () => {
  assert.equal(new Set(of("switch").map(({ turn }) => turn)).size, 10);
  const [one, other] = [0, 1].map((turn) => finishNow(startSound("switch", turn))[0]);
  assert.notDeepEqual(one, other);
  assert.equal(new Set(of("bell").map(({ turn }) => turn)).size, 12);
  assert.ok(of("bell").every(({ rate }) => rate === 1), "la campana es una sola: no cambia de nota");
  const booms = of("boom");
  booms.forEach(({ turn, rate, at }, i) => {
    for (const other of booms.slice(0, i)) assert.ok(turn !== other.turn || Math.abs(rate - other.rate) > 0.015, `el de los ${at} es el de los ${other.at}`);
    assert.notEqual(turn, booms[i - 1]?.turn, `y dos seguidos nunca son la misma toma: ${at}`);
  });
  assert.ok(booms.every(({ rate }) => Math.abs(rate - 1) <= 0.0601));
});

test("la sala contesta con la misma fuerza que el golpe, así se puede decir cuánta va", () => {
  for (const name of ["small", "big"]) {
    for (const side of makeRoom(name)) isNear(side.reduce((sum, value) => sum + value * value, 0), 1, 0.02, name);
  }
  assert.ok(makeRoom("big")[0].length > makeRoom("small")[0].length * 3);
});

// ---------- El reproductor, en un contexto de mentira ----------

/** Un nudo de la mesa: anota sus parámetros, y no suena. */
class Param {
  constructor(value) { this.value = value; this.moves = []; }
  move(kind, value, at) { this.moves.push({ kind, value, at }); return this; }
  setValueAtTime(value, at) { return this.move("set", value, at); }
  linearRampToValueAtTime(value, at) { this.value = value; return this.move("ramp", value, at); }
  setTargetAtTime(value, at) { return this.move("target", value, at); }
  cancelScheduledValues(at) { this.moves = this.moves.filter((move) => move.at < at); return this; }
}
class Knot {
  constructor(ctx, options = {}) { this.ctx = ctx; this.options = options; this.gain = new Param(options.gain ?? 1); }
  connect(other) { return other; }
}
class Source extends Knot {
  start(when = 0, offset = 0) { this.when = when; this.offset = offset; if (!this.options.loop) this.ctx.played.push(this); }
  stop(when) { this.stopped = when; }
}
class FakeContext {
  sampleRate = RATE;
  currentTime = 100;
  outputLatency = 0.05;
  state = "running";
  destination = {};
  played = [];
  resumed = 0;
  createGain() { return new Knot(this); }
  createBuffer(channels, length, rate) { const sides = Array.from({ length: channels }, () => new Float32Array(length)); return { rate, numberOfChannels: channels, duration: length / RATE, getChannelData: (i) => sides[i], copyToChannel: (side, i) => sides[i].set(side) }; }
  async resume() { this.resumed++; this.state = "running"; }
  async suspend() { this.state = "suspended"; }
  async close() { this.state = "closed"; }
}
const KNOTS = ["GainNode", "BiquadFilterNode", "DynamicsCompressorNode", "WaveShaperNode", "ConvolverNode", "StereoPannerNode"];

beforeEach(() => {
  for (const name of KNOTS) globalThis[name] = Knot;
  globalThis.AudioBufferSourceNode = Source;
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
});
afterEach(() => {
  for (const name of [...KNOTS, "AudioBufferSourceNode"]) delete globalThis[name];
  mock.timers.reset();
});

/** Todos los sonidos, hechos una sola vez para todas las pruebas: en la pared se hacen diez minutos antes. */
const KIT = new Map();
for (const { kind, turn } of [...SCORE, ...OPENING_SOUNDS, TOUCH]) {
  if (KIT.has(`${kind} ${turn}`)) continue;
  const sides = finishNow(startSound(kind, turn));
  KIT.set(`${kind} ${turn}`, { numberOfChannels: sides.length, duration: sides[0].length / RATE });
}

/** Una pared que va por ese segundo. `pass` deja pasar el tiempo, de a medio segundo. */
function wall(since, { second = -Infinity, isStill = false, goesUp = true, kit = KIT } = {}) {
  const ctx = new FakeContext();
  const hour = { since, second, isRunning: true };
  const player = new WallPlayer(ctx, { since: () => hour.since, second: () => hour.second, isStill: () => isStill, goesUp: () => goesUp });
  for (const [name, buffer] of kit) player.desk.made.set(name, buffer);
  player.run(true);
  const pass = (seconds) => {
    for (let left = seconds; left > 1e-9; left -= 0.5) {
      ctx.currentTime += 0.5;
      if (hour.isRunning) [hour.since, hour.second] = [hour.since + 0.5, hour.second + 0.5];
      mock.timers.tick(500);
    }
  };
  /** Lo que quedó por sonar, o sonando, sin que nadie lo haya cortado. */
  const alive = () => ctx.played.filter(({ stopped, when, options }) => stopped === undefined && when + options.buffer.duration > ctx.currentTime);
  return { ctx, hour, player, pass, alive };
}

test("el trueno de las doce sale medio segundo después de las doce, contando lo que tarda el parlante", () => {
  const { ctx, pass } = wall(-4.3);
  pass(5);
  // Las doce caen cuando el reloj del sonido marca 104,3; y lo que se agenda para ya, se oye 50 milésimas después.
  const twelve = 104.3 - ctx.outputLatency;
  assert.ok(ctx.played.some(({ when }) => Math.abs(when - twelve - 0.5) < 0.002), "el trueno");
  assert.deepEqual(ctx.played.filter(({ when }) => when > twelve - 0.499 && when < twelve + 0.498).length, 0, "y en el silencio, nada");
});

test("sin nadie adentro, o con la isla dibujada, la cámara no sube al cielo: ahí no se ahogan los fuegos ni se oye la aguja girar", () => {
  const starts = (goesUp) => {
    const { ctx, pass } = wall(5, { goesUp });
    pass(2.5);
    return ctx.played.length;
  };
  assert.equal(starts(true) - starts(false), SCORE.filter(({ kind }) => kind === "ratchet").length);
});

test("si la página se traba un segundo, lo que venía ya estaba agendado", () => {
  const { ctx, hour, pass } = wall(-3.6);
  const before = ctx.played.length;
  assert.ok(ctx.played.filter(({ when }) => when > ctx.currentTime + 1).length >= 4, "los próximos dos segundos");
  ctx.currentTime += 1.2;
  hour.since += 1.2;
  mock.timers.tick(500);
  pass(0.5);
  const starts = ctx.played.map(({ when }) => when);
  assert.ok(ctx.played.length > before);
  assert.equal(new Set(starts.map((when) => when.toFixed(3))).size, starts.length, "y ninguno sale dos veces");
});

/** Cuánto deja pasar la compuerta en ese instante del reloj del sonido: 1 es todo, 0 es silencio. */
function gateAt(player, time) {
  let [level, since] = [1, -Infinity];
  for (const { kind, value, at } of player.desk.gate.gain.moves) {
    if (at > time) return kind === "ramp" && Number.isFinite(since) ? level + ((value - level) * (time - since)) / (at - since) : level;
    [level, since] = [value, at];
  }
  return level;
}

test("si la página se traba justo antes de las doce la pared no queda muda: los silencios terminan igual, y a horario", () => {
  for (let from = -4; from < 1; from += 0.25) {
    for (const lasts of [0.6, 1.2, 1.6, 2.35, 3, 4.5]) {
      const { ctx, hour, player, pass } = wall(from - 2);
      pass(2);
      ctx.currentTime += lasts;
      hour.since += lasts;
      mock.timers.tick(500);
      const back = hour.since;
      pass(8);
      const zero = ctx.currentTime - ctx.outputLatency - hour.since;
      for (let since = back + 0.1; since < 3; since += 0.05) {
        // En las puntas del silencio está a medio cerrar
        if (Math.abs(Math.abs(since) - 0.5) < 0.05) continue;
        assert.equal(gateAt(player, zero + since), Math.abs(since) < 0.5 ? 0 : 1, `se trabó ${lasts} s desde el ${from}: a los ${since.toFixed(2)}`);
      }
    }
  }
});

test("quien lleva el día al principio cuando están por ser las doce oye los golpes en la puerta y a la gente que entra", () => {
  for (const since of [-2.3, -1.4, -0.7, -0.2, 0.3, 1, 36.4]) {
    const { ctx, hour, player, pass } = wall(since - 0.5, { second: 36 });
    pass(0.5);
    Object.assign(hour, { since: -Infinity, second: 0 });
    player.look();
    const now = ctx.currentTime;
    for (let later = 0.05; later < 12; later += 0.05) assert.equal(gateAt(player, now + later), 1, `estaba en el ${since}: a los ${later.toFixed(2)}`);
  }
});

test("al pausar no queda nada sonando ni por sonar, y al seguir retoma donde iba", () => {
  const { ctx, hour, player, pass, alive } = wall(-4);
  pass(1);
  hour.isRunning = false;
  player.run(false);
  assert.deepEqual(alive(), []);
  assert.ok(ctx.played.every(({ stopped }) => stopped === undefined || stopped <= ctx.currentTime + 0.05), "corta en milésimas");
  const paused = ctx.played.length;
  pass(4);
  assert.equal(ctx.played.length, paused, "en pausa no suena nada");
  hour.isRunning = true;
  player.run(true);
  pass(1);
  assert.ok(ctx.played.length > paused);
});

test("si el segundo salta o vuelve atrás, lo viejo se corta y lo nuevo sale en su lugar", () => {
  for (const [from, to] of [[1, -5], [-4, 3], [13, 40]]) {
    const { ctx, hour, player, pass } = wall(from);
    pass(0.5);
    const old = [...ctx.played];
    hour.since = to;
    player.look();
    assert.ok(old.every(({ stopped, when, options }) => stopped !== undefined || when + options.buffer.duration <= ctx.currentTime), `de ${from} a ${to}`);
    const fresh = ctx.played.slice(old.length);
    const zero = ctx.currentTime - ctx.outputLatency - to;
    const expected = SCORE.filter(({ at }) => at > to + 0.06 && at <= to + 2).length;
    assert.equal(fresh.filter(({ when, offset }) => offset === 0 && when > zero + to + 0.06).length, expected, `de ${from} a ${to}`);
  }
});

test("quien llega tarde oye lo largo por donde va, y ningún golpe viejo", () => {
  const { ctx } = wall(-20);
  const late = ctx.played.filter(({ offset }) => offset > 0);
  assert.equal(late.length, 1, "el aire de la noche, que empezó hace diez segundos");
  isNear(late[0].offset, 10, 0.1, "por la mitad");
});

test("lo que todavía no está hecho no traba la pantalla: espera a estarlo, y recién a último momento se hace de una vez", () => {
  const { ctx, player, pass } = wall(-3, { kit: new Map() });
  // En los próximos dos segundos suena también la llave del dos, pero falta.
  assert.deepEqual([...player.desk.made.keys()].sort(), ["heart 0", "heart 1", "switch 7"], "solo lo que ya casi suena");
  pass(2.5);
  const zero = 103 - ctx.outputLatency;
  assert.equal(ctx.played.filter(({ when }) => when > zero - 2 && when < zero - 0.5).length, SCORE.filter(({ at }) => at > -2 && at < -0.5).length, "y no falta ninguno");
  const late = wall(-20, { kit: new Map() });
  assert.ok(!late.player.desk.made.has("air 0"), "el aire, que es largo, espera");
  late.player.desk.made.set("air 0", KIT.get("air 0"));
  late.pass(0.5);
  isNear(late.ctx.played.find(({ offset }) => offset > 0).offset, 10.5, 0.1, "y entra por donde va");
});

test("en un parlante que va a otra velocidad las salas van a la suya: el navegador no acepta otra cosa", () => {
  const ctx = new FakeContext();
  ctx.sampleRate = 44_100;
  const player = new WallPlayer(ctx, { since: () => -Infinity, second: () => -Infinity, isStill: () => false, goesUp: () => true });
  for (const room of Object.values(player.desk.rooms)) assert.equal(room.options.buffer.rate, 44_100);
});

test("si el equipo durmió, vuelve a sonar solo", async () => {
  const { ctx, pass } = wall(-6);
  const before = ctx.played.length;
  ctx.state = "suspended";
  pass(2.5);
  assert.equal(ctx.resumed, 1, "lo pide una sola vez");
  await new Promise((done) => setImmediate(done));
  assert.ok(ctx.played.length > before);
});

test("cuando no hay nada para tocar suelta el parlante, y lo vuelve a tomar para lo que sigue", async () => {
  const { ctx, hour, player, pass } = wall(44);
  pass(4);
  assert.equal(ctx.state, "running", "todavía caen las últimas chispas");
  pass(8);
  assert.equal(ctx.state, "suspended", "a los cincuenta segundos, la música de la fiesta es de la fiesta");
  player.touch();
  await new Promise((done) => setImmediate(done));
  assert.equal(ctx.state, "running", "un toque contesta igual");
  hour.since = 2;
  player.look();
  pass(6);
  assert.equal(ctx.state, "running");
});

test("después de una pausa, un toque se vuelve a oír", () => {
  const { player } = wall(3);
  const gate = () => player.desk.gate.gain.moves.at(-1).value;
  player.run(false);
  assert.equal(gate(), 0, "en la pausa se calla también la sala");
  player.touch();
  assert.equal(gate(), 1);
});

test("El día otra vez empieza con dos golpes en la puerta, y con movimiento reducido no golpea nadie", () => {
  const starts = (options) => wall(-Infinity, { second: 0, ...options }).ctx.played.map(({ when }) => Math.round((when - 100 + 0.05) * 100) / 100);
  assert.deepEqual(starts(), [0.25, 0.52]);
  assert.deepEqual(starts({ isStill: true }), []);
});

test("en el día repetido cada persona que entra suena un paso más arriba, y si entran juntas se las oye de a una", () => {
  /** La nota de una tablilla: la altura con más fuerza, contando cuántas veces cruza el cero. */
  const pitch = (turn) => finishNow(startSound("wood", turn))[0].slice(600, 3000).reduce((crossings, value, i, all) => crossings + (i > 0 && value * all[i - 1] < 0 ? 1 : 0), 0);
  const notes = Array.from({ length: WOODS }, (_, i) => pitch(personSound(i + 1).turn));
  assert.ok(notes.every((note, i) => i === 0 || note > notes[i - 1]), notes.join(" "));

  const { ctx, hour, player } = wall(-Infinity, { second: 10 });
  const from = ctx.played.length;
  for (let total = 1; total <= 5; total++) player.person(total);
  const starts = ctx.played.slice(from).map(({ when }) => when);
  assert.equal(starts.length, 5);
  assert.ok(starts.every((when, i) => i === 0 || when - starts[i - 1] >= 0.0899), "noventa milésimas entre una y otra");
  player.run(false);
  player.person(6);
  player.run(true);
  hour.since = -4;
  player.person(7);
  assert.equal(ctx.played.slice(from).filter(({ options }) => options.buffer.duration < 0.31 && options.buffer.duration > 0.29).length, 5, "ni en pausa ni durante la cuenta");
});

test("los sonidos se hacen antes de que hagan falta, de a pedazos cortos y en el orden en que suenan", () => {
  const { player } = wall(-Infinity, { kit: new Map() });
  const expected = [...new Set(SCORE.filter(({ at }) => at >= -1).map(({ kind, turn }) => `${kind} ${turn}`))];
  const { made } = player.desk;
  player.prepare(-1);
  mock.timers.tick(0);
  assert.ok(made.size < expected.length, "no todo de una vez");
  for (let i = 0; i < 50_000 && made.size < expected.length; i++) mock.timers.tick(10);
  assert.deepEqual([...made.keys()], expected, "y lo que ya pasó no se hace");
});

test("se calla en menos de 150 milésimas", () => {
  const { player, ctx } = wall(-5);
  player.mute(true);
  const { volume } = player.desk;
  const last = volume.gain.moves.at(-1);
  assert.deepEqual([last.kind, last.value], ["ramp", 0]);
  assert.ok(last.at - ctx.currentTime < 0.15);
  player.mute(false);
  assert.equal(volume.gain.moves.at(-1).value, 1);
});
