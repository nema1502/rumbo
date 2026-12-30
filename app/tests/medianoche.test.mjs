// El reloj de la medianoche de fin de año (src/lib/medianoche.ts), que comparten la pared y el celular: qué evento cruza el
// año y a qué hora de su lugar, qué toca en cada instante, qué ve quien llega tarde, el ensayo, y que dos pantallas con
// relojes y conexiones distintas se enciendan a la vez, también si la señal se corta antes.
import assert from "node:assert/strict";
import { test } from "node:test";

const { countText, currentNewYear, midnightAt, newYearOf, rehearsalOf, ServerClock } = await import("../src/lib/medianoche.ts");

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const at = (iso) => Date.parse(iso);

const LA_PAZ = "America/La_Paz";
/** La fiesta: de las nueve de la noche del 31 a las cuatro de la mañana, en Santa Cruz. */
const PARTY = { startsAt: "2027-01-01T01:00:00Z", endsAt: "2027-01-01T08:00:00Z", timezone: LA_PAZ };
const MIDNIGHT = at("2027-01-01T04:00:00Z");
const party = newYearOf(PARTY);

// ---------- Qué evento cruza el año ----------

test("la fiesta del 31 cruza el año a las doce de su lugar, y el año que se prende es el que empieza", () => {
  assert.deepEqual(party, { at: MIDNIGHT, year: 2027, until: at(PARTY.endsAt), isRehearsal: false });
});

test("las doce son las del lugar del evento, no las de quien mira ni las del servidor", () => {
  const places = {
    "America/Sao_Paulo": "2027-01-01T03:00:00Z",
    "Europe/Madrid": "2026-12-31T23:00:00Z",
    "Asia/Kathmandu": "2026-12-31T18:15:00Z",
    "America/St_Johns": "2027-01-01T03:30:00Z",
    // Allá es verano, y el reloj está una hora adelantado.
    "Pacific/Auckland": "2026-12-31T11:00:00Z",
    "Pacific/Kiritimati": "2026-12-31T10:00:00Z",
    "Pacific/Honolulu": "2027-01-01T10:00:00Z",
  };
  for (const [timezone, midnight] of Object.entries(places)) {
    const instant = at(midnight);
    const event = { startsAt: new Date(instant - 3 * HOUR).toISOString(), endsAt: new Date(instant + 2 * HOUR).toISOString(), timezone };
    assert.deepEqual(newYearOf(event), { at: instant, year: 2027, until: instant + 2 * HOUR, isRehearsal: false }, timezone);
  }
  // Las mismas horas, dichas en otra zona, no son la noche del 31: en Madrid esa fiesta empezaría ya el 1.
  assert.equal(newYearOf({ ...PARTY, timezone: "Europe/Madrid" }), null);
});

test("un evento que no está abierto a las doce del 31 no tiene medianoche", () => {
  const cases = {
    "terminó a las 23:50": { ...PARTY, endsAt: "2027-01-01T03:50:00Z" },
    "termina a las doce en punto": { ...PARTY, endsAt: "2027-01-01T04:00:00Z" },
    "empieza el 1, a las doce en punto": { ...PARTY, startsAt: "2027-01-01T04:00:00Z" },
    "otra noche cualquiera": { ...PARTY, startsAt: "2026-12-30T01:00:00Z", endsAt: "2026-12-30T08:00:00Z" },
    "la fiesta del 30, que sigue después de las doce": { ...PARTY, startsAt: "2026-12-31T01:00:00Z", endsAt: "2026-12-31T08:00:00Z" },
    "la muestra, abierta de diciembre a abril": { ...PARTY, startsAt: "2026-12-27T12:00:00Z", endsAt: "2027-04-30T12:00:00Z" },
    "una charla del 31 a la mañana, sin hora de final": { ...PARTY, startsAt: "2026-12-31T14:00:00Z", endsAt: null },
    "una fecha rota": { ...PARTY, startsAt: "mañana" },
    "una zona que no existe": { ...PARTY, timezone: "America/Camba" },
  };
  for (const [name, event] of Object.entries(cases)) {
    assert.equal(newYearOf(event), null, name);
    for (const now of [MIDNIGHT - 5 * MINUTE, MIDNIGHT - 3 * SECOND, MIDNIGHT, MIDNIGHT + HOUR]) assert.equal(midnightAt(newYearOf(event), now).phase, "far", name);
  }
});

test("la fiesta sin hora de final también cruza, y la que sigue por días no queda dorada para siempre", () => {
  assert.equal(newYearOf({ ...PARTY, endsAt: null })?.at, MIDNIGHT);
  assert.equal(newYearOf({ ...PARTY, endsAt: "2027-01-04T08:00:00Z" })?.until, MIDNIGHT + 12 * HOUR);
});

// ---------- En qué momento va ----------

const phaseAt = (seconds) => midnightAt(party, MIDNIGHT + seconds * SECOND).phase;

test("cada momento empieza y termina cuando le toca", () => {
  const moments = [
    ["far", -DAY / SECOND, -600.001],
    ["soon", -600, -60.001],
    ["lastMinute", -60, -10.001],
    ["lastTen", -10, -0.501],
    ["dark", -0.5, -0.001],
    ["fireworks", 0, 39.999],
    ["golden", 40, 4 * 3600 - 0.001],
    ["far", 4 * 3600, 90 * 24 * 3600],
  ];
  for (const [phase, from, until] of moments) assert.deepEqual([phaseAt(from), phaseAt((from + until) / 2), phaseAt(until)], [phase, phase, phase], `${from}`);
});

test("los últimos diez son un número por segundo, del diez al uno, y cada uno sale justo a tiempo", () => {
  for (let count = 10; count >= 1; count--) {
    assert.equal(midnightAt(party, MIDNIGHT - count * SECOND).count, count);
    assert.equal(midnightAt(party, MIDNIGHT - count * SECOND - 1).count, count + 1);
    assert.equal(midnightAt(party, MIDNIGHT - count * SECOND + 500).count, count);
  }
  assert.equal(midnightAt(party, MIDNIGHT).count, 0);
});

test("el número se escribe con minutos mientras falta más de uno, y después solo", () => {
  assert.deepEqual([600, 545, 61, 60, 11, 10, 1].map(countText), ["10:00", "9:05", "1:01", "60", "11", "10", "1"]);
});

test("quien abre la pantalla tarde cae en lo que está pasando: nunca ve una cuenta vieja", () => {
  assert.deepEqual([midnightAt(party, at("2027-01-01T03:59:55Z")).phase, midnightAt(party, at("2027-01-01T03:59:55Z")).count], ["lastTen", 5]);
  const during = midnightAt(party, MIDNIGHT + 12_500);
  assert.deepEqual([during.phase, during.count, during.since], ["fireworks", 0, 12.5]);
  const later = midnightAt(party, at("2027-01-01T04:03:00Z"));
  assert.deepEqual([later.phase, later.count, later.since], ["golden", 0, 180]);
});

/** Va de cambio en cambio, como una pantalla que pone un temporizador con `next`. */
function follow(newYear, from, until) {
  const seen = [];
  for (let now = from; now < until; ) {
    const { phase, count, next } = midnightAt(newYear, now);
    assert.ok(next > 0 && next <= HOUR, `${phase}: ${next}`);
    seen.push({ phase, count, now });
    now += next;
  }
  return seen;
}

test("con un temporizador por cambio no se pierde ningún número, y falte lo que falte el temporizador aguanta", () => {
  const seen = follow(party, MIDNIGHT - 11 * MINUTE, MIDNIGHT + 5 * HOUR);
  const counted = seen.filter(({ phase }) => ["soon", "lastMinute", "lastTen"].includes(phase)).map(({ count }) => count);
  assert.deepEqual(counted, Array.from({ length: 600 }, (_, i) => 600 - i));
  assert.deepEqual([...new Set(seen.map(({ phase }) => phase))], ["far", "soon", "lastMinute", "lastTen", "dark", "fireworks", "golden"]);
  assert.equal(seen.find(({ phase }) => phase === "fireworks").now, MIDNIGHT);
  // Tres meses antes: un temporizador de tres meses saltaría en el acto, y otra vez, y otra vez.
  follow(party, MIDNIGHT - 90 * DAY, MIDNIGHT - 89 * DAY);
});

// ---------- El ensayo ----------

test("?ensayo=20 es una medianoche dentro de veinte segundos, y a los pocos segundos de los fuegos termina sola", () => {
  const now = at("2026-12-30T23:12:07Z");
  const rehearsal = rehearsalOf("20", PARTY, now);
  assert.deepEqual([rehearsal.at - now, rehearsal.year, rehearsal.isRehearsal], [20 * SECOND, 2027, true]);
  const phases = [...new Set(follow(rehearsal, now, now + 5 * MINUTE).map(({ phase }) => phase))];
  assert.deepEqual(phases, ["lastMinute", "lastTen", "dark", "fireworks", "golden", "far"]);
  assert.equal(rehearsalOf(null, PARTY, now), null, "sin pedirlo no hay ensayo");
  for (const [text, seconds] of [["", 20], ["hola", 20], ["-4", 3], ["90", 90], ["99999", 900]]) assert.equal(rehearsalOf(text, PARTY, now).at - now, seconds * SECOND, text);
});

test("?ensayo=21:30 es a esa hora del lugar del evento: la pared y los celulares lo ensayan juntos", () => {
  const evening = at("2026-12-30T23:12:07Z");
  assert.equal(rehearsalOf("21:30", PARTY, evening).at, at("2026-12-31T01:30:00Z"));
  assert.equal(rehearsalOf("21:30", PARTY, evening + 40 * SECOND).at, at("2026-12-31T01:30:00Z"), "abra cuando abra cada pantalla");
  assert.equal(rehearsalOf("9:00", PARTY, evening).at, at("2026-12-31T13:00:00Z"), "si esa hora ya pasó, mañana");
});

test("se ensaya en cualquier evento, con el año nuevo que quede más cerca", () => {
  const common = { startsAt: "2026-11-28T13:00:00Z", endsAt: "2026-11-28T23:00:00Z", timezone: LA_PAZ };
  assert.equal(newYearOf(common), null);
  const yearSaid = (now) => rehearsalOf("20", common, at(now)).year;
  assert.deepEqual(["2026-12-29T20:00:00Z", "2027-01-02T20:00:00Z", "2027-11-02T20:00:00Z"].map(yearSaid), [2027, 2027, 2028]);
  assert.equal(rehearsalOf("20", PARTY, at("2027-11-02T20:00:00Z")).year, 2027, "la fiesta ya tiene su año");
});

test("un ensayo olvidado no se come las doce de verdad", () => {
  const forgotten = rehearsalOf("23:58", PARTY, MIDNIGHT - HOUR);
  assert.equal(currentNewYear(party, forgotten, MIDNIGHT - 11 * MINUTE), forgotten);
  for (const now of [MIDNIGHT - 10 * MINUTE, MIDNIGHT - 2 * MINUTE, MIDNIGHT, MIDNIGHT + HOUR]) assert.equal(currentNewYear(party, forgotten, now), party);
  assert.equal(currentNewYear(party, null, MIDNIGHT - DAY), party);
  assert.equal(currentNewYear(null, null, MIDNIGHT), null);
});

// ---------- La hora del servidor ----------

/** Un azar que siempre da lo mismo. */
function dice(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/**
 * Un aparato de mentira: su reloj de pared va corrido, y cada pregunta tarda lo suyo en ir y en volver. `world.now` es la
 * hora de verdad.
 */
function device(world, { off = 0, there = () => 40, back = () => 40 } = {}) {
  const self = {
    isOnline: true,
    off,
    slept: 0,
    wall: () => world.now + self.off,
    steady: () => world.now - 1_000_000 - self.slept,
    ask: async () => {
      world.now += there();
      if (!self.isOnline) throw new TypeError("fetch failed");
      const said = world.now;
      world.now += back();
      return said;
    },
  };
  return self;
}

test("dos pantallas con relojes distintos y wifi de fiesta se encienden con menos de 150 ms entre una y otra", async () => {
  let worst = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const random = dice(seed);
    // Un viaje corto y, seguido, una espera en la fila: a la ida, a la vuelta, o a los dos lados.
    const trip = () => 15 + 45 * random() + (random() < 0.45 ? 900 * random() ** 3 : 0);
    const world = { now: MIDNIGHT - 25 * MINUTE };
    const wall = new ServerClock(undefined, device(world, { off: 4 * MINUTE, there: trip, back: trip }));
    const phone = new ServerClock(undefined, device(world, { off: -2500, there: trip, back: trip }));
    for (let minute = 0; minute < 20; minute++) {
      await wall.measure(minute === 0 ? 5 : 2);
      await phone.measure(minute === 0 ? 5 : 2);
      world.now += MINUTE;
    }
    const apart = Math.abs(wall.now() - phone.now());
    worst = Math.max(worst, apart, Math.abs(wall.now() - world.now), Math.abs(phone.now() - world.now));
    assert.ok(apart < 150, `con el azar ${seed}, ${apart} ms`);
    assert.ok(Math.abs(wall.now() - world.now) <= wall.error, "nunca le erra por más de lo que dice");
  }
  assert.ok(worst < 75, `${worst}`);
});

test("una vez que midió no necesita la red: si el wifi se cae a las 23:58, las doce son las doce", async () => {
  const world = { now: MIDNIGHT - 20 * MINUTE };
  const laptop = device(world, { off: -7 * MINUTE });
  const clock = new ServerClock(undefined, laptop);
  await clock.measure();
  world.now = MIDNIGHT - 2 * MINUTE;
  laptop.isOnline = false;
  await clock.measure();
  world.now = MIDNIGHT;
  assert.ok(Math.abs(clock.now() - MIDNIGHT) < 1);
  assert.equal(midnightAt(party, clock.now()).phase, "fireworks");
});

test("si alguien cambia la hora del aparato, la cuenta no salta", async () => {
  const world = { now: MIDNIGHT - MINUTE };
  const laptop = device(world);
  const clock = new ServerClock(undefined, laptop);
  await clock.measure();
  laptop.off = 3 * HOUR;
  world.now += 30 * SECOND;
  assert.ok(Math.abs(clock.now() - world.now) < 1);
});

test("el celular que durmió en el bolsillo vuelve con la hora buena, con señal o sin ella", async () => {
  for (const isOnline of [true, false]) {
    const world = { now: MIDNIGHT - HOUR };
    const phone = device(world, { off: 1200 });
    const clock = new ServerClock(undefined, phone);
    await clock.measure();
    // Mientras duerme, el reloj que nunca salta se queda quieto.
    phone.slept = 59 * MINUTE;
    world.now += 59 * MINUTE;
    phone.isOnline = isOnline;
    clock.wake();
    await clock.measure();
    assert.ok(Math.abs(clock.now() - world.now) < 1, `con señal: ${isOnline}`);
  }
});

test("si le corrigen la hora al aparato y después se esconde la pantalla, no es que durmió: la cuenta sigue, con señal o sin ella", async () => {
  for (const jump of [-HOUR, 50 * SECOND, 3 * HOUR]) {
    const world = { now: MIDNIGHT - MINUTE };
    const laptop = device(world);
    const clock = new ServerClock(undefined, laptop);
    await clock.measure();
    laptop.off = jump;
    world.now += 8 * SECOND;
    laptop.isOnline = false;
    clock.rest();
    world.now += 3 * SECOND;
    clock.wake();
    assert.ok(Math.abs(clock.now() - world.now) < 1, `${jump}: ${clock.now() - world.now}`);
    // Y si además se durmió mientras estaba escondida, vuelve con la hora buena.
    clock.rest();
    laptop.slept = 20 * MINUTE;
    world.now += 20 * MINUTE;
    clock.wake();
    assert.ok(Math.abs(clock.now() - world.now) < 1, `durmió, ${jump}`);
  }
});

test("si el reloj de pared vuelve atrasado, lo pusieron en hora: durmiendo solo se puede atrasar el otro", async () => {
  const world = { now: MIDNIGHT - MINUTE };
  const phone = device(world, { off: 4 * MINUTE });
  const clock = new ServerClock(undefined, phone);
  await clock.measure();
  clock.rest();
  phone.off = 0;
  world.now += 5 * SECOND;
  clock.wake();
  assert.ok(Math.abs(clock.now() - world.now) < 1);
});

test("si durmió y nadie avisó, la primera medida que lo desmiente se queda aunque haya tardado más", async () => {
  const world = { now: MIDNIGHT - HOUR };
  let trip = 5;
  const laptop = device(world, { there: () => trip, back: () => trip });
  const clock = new ServerClock(undefined, laptop);
  await clock.measure();
  laptop.slept = 50 * MINUTE;
  world.now += 50 * MINUTE;
  trip = 200;
  await clock.measure(1);
  assert.ok(Math.abs(clock.now() - world.now) < 1);
});

test("sin haber podido medir, vale lo que dijo la página si el reloj está muy corrido, y si no, el del aparato", () => {
  const world = { now: MIDNIGHT - MINUTE };
  const measured = (off, hint) => new ServerClock(hint, device(world, { off })).now() - world.now;
  assert.equal(measured(4 * MINUTE, world.now - 700), -700);
  assert.equal(measured(400, world.now - 700), 400);
  // La página tardó siete segundos en llegar y el aparato está en hora: el que vale es el aparato
  assert.equal(measured(0, world.now - 7000), 0);
  assert.equal(measured(-10_000, world.now - 700), -700, "atrasado diez segundos no puede ser la página");
  assert.equal(measured(400, NaN), 400);
  assert.equal(measured(400, undefined), 400);
  assert.equal(new ServerClock(undefined, device(world)).error, Infinity);
});

test("mide al abrir, cada minuto, al volver a la pantalla y al volver la señal, y al soltarlo no mide más", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = new EventTarget();
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  const world = { now: MIDNIGHT - HOUR };
  const laptop = device(world);
  let asked = 0;
  let told = 0;
  const clock = new ServerClock(undefined, { ...laptop, ask: () => (asked++, laptop.ask()) });
  /** Cuántas veces preguntó desde la última vez que se miró. */
  const since = async () => {
    await new Promise((done) => setTimeout(done, 5));
    const times = asked;
    asked = 0;
    return times;
  };
  const stop = await new Promise((done) => {
    const left = clock.start(() => (told++, done(left)));
  });
  assert.ok(clock.error < Infinity, "avisa recién con la medida hecha");
  assert.equal(await since(), 5);
  t.mock.timers.tick(MINUTE);
  assert.equal(await since(), 2);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(await since(), 0, "escondida no pregunta");
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(await since(), 5);
  window.dispatchEvent(new Event("online"));
  assert.equal(await since(), 5);
  assert.equal(told, 4, "y avisa de cada una: quien tenía un temporizador puesto vuelve a mirar");
  stop();
  t.mock.timers.tick(10 * MINUTE);
  for (const target of [document, window]) for (const event of ["visibilitychange", "online"]) target.dispatchEvent(new Event(event));
  assert.equal(await since(), 0);
});
