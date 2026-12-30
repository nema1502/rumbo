// Las doce en el celular: cuándo entran, y sobre todo cuándo no. El QR manda siempre: solo las ve quien ya cruzó la puerta y no tiene otra
// ventana abierta, un toque lo devuelve, y no saltan dos veces. Va el componente de verdad (midnight/PassMidnight.tsx) con el reloj en la mano;
// cómo se ve y cuánto tarda se miró aparte, en un Chrome.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const { BREATH, BUZZES, OPENS, RESTS, breathFrames, stageAt, veilFrames } = await import("../src/components/pass/midnight/when.ts");
const { twelveMemory } = await import("../src/components/pass/midnight/memory.ts");
const { SHOW } = await import("../src/world/midnight-show.ts");
const { dictionaries } = await import("../src/i18n/index.ts");
const medianoche = await import("../src/lib/medianoche.ts");

const AT = Date.parse("2027-01-01T04:00:00Z");
const NIGHT = { at: AT, year: 2027, until: AT + 5 * 3600_000, isRehearsal: false };
const PARTY = { startsAt: "2027-01-01T01:00:00Z", endsAt: "2027-01-01T09:00:00Z", timezone: "America/La_Paz" };

/** Un navegador que recuerda lo que se le anota. */
function store(kept = {}) {
  return { kept, getItem: (key) => kept[key] ?? null, setItem: (key, value) => void (kept[key] = value), removeItem: (key) => delete kept[key] };
}

// ---------- Los tiempos ----------

test("va de momento en momento: diez minutos antes se prepara, a los quince segundos entra, y terminada la noche no hay nada", () => {
  const at = (since) => stageAt(NIGHT, AT + since * 1000);
  const [far, ready, live, late, over] = [-601, -600, OPENS, RESTS, 5 * 3600].map((since) => at(since).stage);
  assert.deepEqual([far, ready, live, late, over], ["far", "ready", "live", "late", "far"]);
  assert.equal(at(-601).next, 1000);
  assert.equal(at(-600).next, (600 + OPENS) * 1000);
  assert.equal(at(0).next, RESTS * 1000);
  assert.ok(at(-40 * 24 * 3600).next <= 3600_000, "un temporizador no aguanta un mes");
  assert.equal(stageAt(null, AT).stage, "far");
});

test("cada número es un solo golpe de luz, más apagado que el anterior, y el último medio segundo es negro", () => {
  const frames = veilFrames().map(({ offset, opacity }) => ({ since: OPENS * (1 - offset), light: 1 - opacity }));
  frames.reduce((before, now) => (assert.ok(now.since >= before.since - 1e-9), now));
  assert.deepEqual([frames[0].since, frames.at(-1).since + 0], [OPENS, 0]);
  const peaks = frames.filter(({ light }, i) => light > (frames[i - 1]?.light ?? 0) && light > (frames[i + 1]?.light ?? 0));
  assert.equal(peaks.length, 10, "uno por segundo");
  peaks.reduce((before, now) => (assert.ok(now.light < before.light && now.since - before.since > 0.99), now));
  assert.ok(frames.filter(({ since }) => since > -0.51).every(({ light }) => light === 0));
});

test("la mano siente cada número y el trueno, y entre uno y otro se queda quieta", () => {
  assert.equal(BUZZES.length, 11);
  assert.ok(BUZZES.every(({ at }) => at < -0.5 || at >= 0.5), "a oscuras, y con la luz muda, no vibra");
  assert.equal(BUZZES.at(-1).at, 0.5);
});

test("la luz respira con los fuegos de la pared, sin un golpe por fuego", () => {
  const frames = breathFrames();
  const step = (BREATH.until - BREATH.from) / (frames.length - 1);
  assert.deepEqual([frames[0].opacity, frames.at(-1).opacity], [1, 1], "empieza y termina con toda la luz: lo último es el afiche");
  assert.ok(frames.every(({ opacity }) => opacity >= 0.25 && opacity <= 1));
  // Un destello es subir y bajar. Se cuentan los que se notan, en cualquier segundo
  const turns = [];
  let [low, high, isRising] = [frames[1].opacity, frames[1].opacity, true];
  frames.slice(1, -1).forEach(({ opacity }, i) => {
    [low, high] = [Math.min(low, opacity), Math.max(high, opacity)];
    if (isRising ? high - opacity > 0.1 : opacity - low > 0.1) {
      if (isRising) turns.push((i + 1) * step);
      [low, high, isRising] = [opacity, opacity, !isRising];
    }
  });
  assert.ok(turns.length > 5, "se nota");
  for (const at of turns) assert.ok(turns.filter((other) => other >= at && other < at + 1).length <= 1, `dos golpes de luz cerca de ${at + BREATH.from}`);
  // Y con el sauce del segundo acto, sube
  const second = SHOW.find(({ at }) => at > 14).at;
  const near = (since) => frames[Math.round((since - BREATH.from) / step)].opacity;
  assert.ok(near(second + 0.5) > near(second - 1) + 0.3);
});

/** El reloj de la credencial (useNewYear.ts), con la hora en la mano y un servidor que anota cuántas veces le preguntan. */
function clockOf(now, { times = PARTY, asked = null } = {}) {
  const world = { now, measures: 0, first: null };
  const hook = componente("components/pass/midnight/useNewYear.ts", {
    "@/lib/medianoche.ts": { ...medianoche, ServerClock: class { now = () => world.now; wake() {} start = (first) => (world.measures++, (world.first = first), () => {}); } },
  });
  const listeners = globalThis.document;
  globalThis.document = new EventTarget();
  const draw = () => [1, 2, 3].map(() => hook.render("useNewYear", { ...times, asked, now })).at(-1);
  return {
    world, draw,
    /** Pasa el tiempo hasta que el reloj quería volver a mirar. */
    wait() {
      const timer = hook.timers.filter(({ active }) => active).at(-1);
      timer.active = false;
      world.now += timer.ms;
      timer.fn();
      return timer.ms;
    },
    done: () => (globalThis.document = listeners),
  };
}

test("a la red no le pregunta la hora hasta que falta poco, y en un evento común no mira nada", (t) => {
  const days = clockOf(AT - 50 * 3600_000);
  t.after(days.done);
  assert.equal(days.draw().stage, "far");
  assert.equal(days.wait(), 3600_000, "de hora en hora");
  days.draw();
  assert.equal(days.world.measures, 0);
  while (days.world.now < AT - 2 * 3600_000) (days.wait(), days.draw());
  assert.equal(days.world.now, AT - 2 * 3600_000);
  assert.equal(days.world.measures, 1, "dos horas antes empieza a medir");
  days.world.first();
  while (days.draw().stage === "far") days.wait();
  assert.equal(days.world.now, AT - 600_000);
  assert.equal(days.draw().since(), -600);

  const common = clockOf(AT - 60_000, { times: { startsAt: "2026-12-05T20:00:00Z", endsAt: "2026-12-06T09:00:00Z", timezone: "America/La_Paz" } });
  common.draw();
  common.wait();
  assert.deepEqual([common.draw().newYear, common.draw().stage, common.world.measures], [null, "far", 0]);
});

/** Un celular que adelanta esos segundos, o que atrasa. Lleva el reloj de verdad (ServerClock), y la hora buena la sabe el servidor, que contesta cuando la prueba quiere. */
async function onPhone(ahead, since, check) {
  const world = { truth: AT + since * 1000, slept: 0, asked: [] };
  const device = {
    wall: () => world.truth + ahead * 1000,
    // Este no se corre, pero mientras el celular duerme se queda quieto
    steady: () => world.truth - AT + 1e8 - world.slept,
    ask: () => new Promise((resolve, reject) => world.asked.push({ resolve, reject })),
  };
  const hook = componente("components/pass/midnight/useNewYear.ts", {
    "@/lib/medianoche.ts": { ...medianoche, ServerClock: class extends medianoche.ServerClock { constructor(hint) { super(hint, device); } } },
  });
  const props = { ...PARTY, asked: null, now: world.truth };
  const draw = () => [1, 2, 3].map(() => hook.render("useNewYear", props)).at(-1);
  /** El servidor contesta lo que le preguntaron, o no hay señal. Dice en qué momento cree que está, y a cuántos segundos de las doce. */
  const answer = async (isOnline = true) => {
    for (let i = 0; i < 6; i++) {
      for (const { resolve, reject } of world.asked.splice(0)) isOnline ? resolve(world.truth) : reject(new Error("sin señal"));
      await settle();
    }
    const { stage, since: now } = draw();
    return [stage, Math.round(now())];
  };
  try {
    await check({ world, draw, answer });
  } finally {
    hook.dispose();
  }
}

test("un celular con la hora corrida no se adelanta a las doce ni se las pierde: sin medirla solo se pinta, y con la hora medida va con los demás", async () => {
  for (const ahead of [300, 90, 20, 2, 0, -2, -150, -3 * 3600, 26 * 3600]) {
    for (const [since, stage] of [[-180, "ready"], [-9, "live"], [40, "late"]]) {
      await onPhone(ahead, since, async ({ draw, answer }) => {
        const before = draw();
        assert.equal(before.stage, "ready", `adelanta ${ahead} s, faltan ${-since}: todavía no se sabe qué hora es`);
        assert.deepEqual(await answer(), [stage, since], `adelanta ${ahead} s, faltan ${-since}`);
        assert.notEqual(draw().since, before.since, "y lo que se contaba con la hora del celular se cuenta de nuevo");
      });
    }
  }
  // Con dos horas y diez de adelanto, una hora y media antes ya creía que era año nuevo
  await onPhone(7800, -5400, async ({ draw, answer }) => {
    draw();
    assert.equal((await answer())[0], "far");
  });
});

test("sin señal sale igual, y en su hora: alcanza con la que vino en la página", async () => {
  for (const ahead of [300, -3 * 3600, 0]) {
    await onPhone(ahead, -9, async ({ draw, answer }) => {
      draw();
      assert.deepEqual(await answer(false), ["live", -9], `adelanta ${ahead} s`);
    });
  }
});

test("un celular corrido que durmió tres horas con la credencial abierta se despierta a tiempo", async () => {
  await onPhone(300, -3 * 3600, async ({ world, draw, answer }) => {
    assert.deepEqual([draw().stage, world.asked.length], ["far", 0], "falta mucho: no se le pregunta nada a la red");
    Object.assign(world, { truth: AT - 60_000, slept: 3 * 3600_000 - 60_000 });
    document.dispatchEvent(new Event("visibilitychange"));
    draw();
    assert.deepEqual(await answer(), ["ready", -60]);
  });
});

test("un ensayo arranca recién con la hora medida, y termina solo", (t) => {
  const start = Date.parse("2026-12-30T15:00:00Z");
  const show = clockOf(start, { asked: "20" });
  t.after(show.done);
  assert.equal(show.draw().stage, "far");
  assert.equal(show.world.measures, 1, "la mide enseguida");
  show.world.now += 800;
  show.world.first();
  const { newYear, stage } = show.draw();
  assert.deepEqual([newYear.isRehearsal, newYear.at, stage], [true, start + 20_800, "ready"]);
  const stages = [];
  while (stages.at(-1) !== "far") (show.wait(), stages.push(show.draw().stage));
  assert.deepEqual([...new Set(stages)], ["live", "late", "far"]);
});

// ---------- Lo que recuerda ----------

test("no salta dos veces; si la página se recarga en el medio entra una vez más, y si se cayó al pintar no lo vuelve a intentar", () => {
  const kept = store();
  const open = () => twelveMemory(kept, "ABCDEFGH", 2027);
  const first = open();
  assert.equal(first.isDue(), true);
  first.opened();
  assert.equal(open().isDue(), true, "se recargó sin que la cerrara");
  open().opened();
  assert.equal(open().isDue(), false, "dos veces ya es mucho");
  const other = twelveMemory(kept, "HGFEDCBA", 2027);
  assert.equal(other.isDue(), true, "la credencial de otra persona en el mismo celular");
  other.done();
  assert.equal(twelveMemory(kept, "HGFEDCBA", 2027).isDue(), false, "la vio, o la cerró");
  assert.equal(twelveMemory(kept, "HGFEDCBA", 2028).isDue(), true, "el año que viene es otra noche");
  // Dos pestañas de la misma credencial: lo que se vio en una no salta en la otra
  const [here1, here2] = [twelveMemory(kept, "AAAAAAAA", 2027), twelveMemory(kept, "AAAAAAAA", 2027)];
  here1.done();
  assert.equal(here2.isDue(), false);
  // Se cayó con el lápiz en la mano
  const weak = store();
  twelveMemory(weak, "ABCDEFGH", 2027).painting(true);
  assert.equal(twelveMemory(weak, "ABCDEFGH", 2027).isDue(), false);
  // Un ensayo se repite, y sin lugar donde anotar anda igual
  twelveMemory(null, "ABCDEFGH", 2027).done();
  assert.equal(twelveMemory(null, "ABCDEFGH", 2027).isDue(), true);
  const locked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
  const here = twelveMemory(locked, "ABCDEFGH", 2027);
  here.done();
  assert.equal(here.isDue(), false);
});

// ---------- La pantalla ----------

const own = Object.getOwnPropertyDescriptor(globalThis, "navigator");
let page, storage;
beforeEach(() => {
  page = Object.assign(new EventTarget(), { hidden: false, window: null, querySelector: (what) => (what === "dialog[open]" ? page.window : null) });
  storage = store();
  Object.assign(globalThis, { document: page, window: new EventTarget(), localStorage: storage });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
});
afterEach(() => {
  for (const name of ["document", "window", "localStorage"]) delete globalThis[name];
  Object.defineProperty(globalThis, "navigator", own);
});

const settle = () => new Promise((done) => setImmediate(done));

/** Una credencial en la noche del 31, con la hora en `night.since`. */
function openPass({ lang = "es", fails = false, ...props } = {}) {
  const night = { newYear: NIGHT, stage: "ready", since: -100 };
  const log = [];
  const since = () => night.since;
  const midnight = componente("components/pass/midnight/PassMidnight.tsx", {
    "./useNewYear.ts": { useNewYear: () => ({ newYear: night.newYear, stage: night.stage, since }) },
    "./Twelve.tsx": { Twelve: "Twelve" },
    "./PosterFigure.tsx": { PosterFigure: "PosterFigure", figureIn: () => ({ figure: {}, isSeated: false }) },
    "../glow/poster.ts": {
      paintPoster: async ({ words }) => {
        log.push("pinta");
        if (fails) throw new Error("no hay memoria");
        return { words };
      },
      factsLayer: ({ together }) => (log.push(`somos ${together?.count ?? "nadie"}`), { together }),
      posterFile: async ({ facts }) => ({ name: "rumbo.jpg", count: facts.together?.count }),
    },
    "@/i18n/client.tsx": { useLang: () => lang, useT: () => (key, vars) => dictionaries[lang][key].replace(/\{(\w+)\}/g, (_, name) => vars[name]) },
    "@/components/evento/CredencialAlDia.tsx": { useSeguirDeCerca: () => follow },
    "@/lib/escaner-dispositivo.ts": { mantenerPantalla: () => (log.push("prendida"), () => log.push("se puede apagar")) },
  });
  const follow = (isClose) => void log.push(isClose ? "pregunta seguido" : "calla");
  const poster = { current: null };
  const now = {
    passId: "ABCDEFGH", name: "Beto Mejía", character: null, isSample: false, isInside: true, entered: 15, poster,
    event: { id: "e", name: "La puerta del 2027", timezone: "America/La_Paz" },
    newYear: { startsAt: PARTY.startsAt, endsAt: PARTY.endsAt, place: "Santa Cruz de la Sierra", rehearsal: null, now: AT - 100_000 },
    onLeave: () => log.push("vuelve el QR"),
    ...props,
  };
  /** React vuelve a dibujar cuando algo cambia, y lo que esperaba su turno pasa. */
  const draw = async () => {
    for (let i = 0; i < 5; i++) {
      midnight.render("PassMidnight", now);
      for (const timer of midnight.timers.filter(({ active, ms }) => active && (ms === 300 || ms === 0))) (timer.active = false), timer.fn();
      await settle();
    }
    return nodes(midnight.render("PassMidnight", now));
  };
  return {
    log, now, poster, midnight,
    /** Pasa el tiempo hasta ese segundo. */
    async to(second, stage, change = {}) {
      Object.assign(night, { since: second, stage });
      Object.assign(now, change);
      return draw();
    },
    /** Los relojes que esperaban eso, o los que miran de rato en rato. */
    async tick(ms) {
      for (const timer of [...midnight.timers, ...midnight.intervals].filter((one) => one.active && one.ms === ms)) timer.fn();
      return draw();
    },
    night,
  };
}
const twelveIn = (drawn) => drawn.find(({ type }) => type === "Twelve");

test("quien ya entró la ve quince segundos antes, y un toque devuelve el QR", async () => {
  const pass = openPass();
  assert.equal(twelveIn(await pass.to(-100, "ready")), undefined, "primero se pinta, sin que se vea nada");
  assert.ok(pass.log.includes("pinta") && pass.log.includes("prendida"));
  const shown = twelveIn(await pass.to(-15, "live"));
  assert.deepEqual([shown.props.since, shown.props.isLate, shown.props.year], [-15, false, 2027]);
  await pass.to(RESTS + 1, "late");
  shown.props.onLeave();
  assert.equal(twelveIn(await pass.to(RESTS + 2, "late")), undefined);
  assert.equal(pass.log.filter((what) => what === "vuelve el QR").length, 1);
  // Ya la vio: no sale al volver a mirar el celular, ni al abrir su credencial de nuevo
  await pass.to(60, "late");
  page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(twelveIn(await pass.to(61, "late")), undefined);
  assert.equal(twelveIn(await openPass().to(120, "late")), undefined);
});

test("quien la toca sin querer mientras se cuenta, o en pleno abrazo, tiene su QR, y encuentra su afiche al volver a mirar el celular", async () => {
  const count = async (touches = -6, props) => {
    const pass = openPass(props);
    await pass.to(-100, "ready");
    twelveIn(await pass.to(touches, "live")).props.onLeave();
    return pass;
  };
  const pass = await count();
  const look = () => page.dispatchEvent(new Event("visibilitychange"));
  for (const [since, stage] of [[-5, "live"], [-3, "live"], [3, "live"]]) {
    look();
    assert.equal(twelveIn(await pass.to(since, stage)), undefined, `a los ${since} no vuelve a saltar: para eso la tocó`);
  }
  assert.equal(twelveIn(await pass.to(60, "late")), undefined, "ni cuando ya pasó, si tiene su credencial a la vista");
  page.hidden = true;
  look();
  assert.equal(twelveIn(await pass.to(400, "late")), undefined);
  page.hidden = false;
  look();
  const late = twelveIn(await pass.tick(500));
  assert.deepEqual([late.props.isLate, late.props.file.name], [true, "rumbo.jpg"]);
  late.props.onLeave();
  look();
  assert.equal(twelveIn(await pass.to(500, "late")), undefined, "y una sola vez");

  // Lo mismo si cerró la página y abrió de nuevo su enlace, también si la tocó con el título a medio escribir
  for (const [touches, passId] of [[-6, "AAAAAAAA"], [1, "BBBBBBBB"], [RESTS - 0.5, "CCCCCCCC"]]) {
    await count(touches, { passId });
    assert.equal(twelveIn(await openPass({ passId }).to(120, "late"))?.props.isLate, true, `la tocó a los ${touches}`);
  }
});

test("quien no entró sigue con su QR: no se le pinta nada, y no ve nada", async () => {
  const pass = openPass({ isInside: false });
  for (const [since, stage] of [[-100, "ready"], [-15, "live"], [2, "live"], [90, "late"]]) assert.equal(twelveIn(await pass.to(since, stage)), undefined);
  assert.deepEqual(pass.log, []);
  assert.equal(pass.poster.current(), null, "y lo que comparte es su credencial de siempre");
  // Cruza la puerta a los dos segundos: cae donde va
  assert.equal(twelveIn(await pass.to(2, "live", { isInside: true })).props.since, 2);
});

test("con otra ventana abierta, o con el celular guardado, no interrumpe: entra al volver, donde va, o cuando ya pasó", async () => {
  const pass = openPass();
  await pass.to(-100, "ready");
  page.window = {};
  assert.equal(twelveIn(await pass.to(-15, "live")), undefined, "se está vistiendo");
  pass.night.since = -8;
  assert.equal(twelveIn(await pass.tick(500)), undefined);
  page.window = null;
  page.hidden = true;
  assert.equal(twelveIn(await pass.tick(500)), undefined, "lo guardó");
  page.hidden = false;
  pass.night.since = -4;
  assert.equal(twelveIn(await pass.tick(500)).props.since, -4);

  const later = openPass({ passId: "HGFEDCBA" });
  await later.to(-100, "ready");
  page.hidden = true;
  await later.to(5, "live");
  assert.equal(twelveIn(await later.to(400, "late")), undefined);
  page.hidden = false;
  const { isLate, file } = twelveIn(await later.tick(500)).props;
  assert.deepEqual([isLate, file.name], [true, "rumbo.jpg"], "encuentra la puerta, que se le abre, y el botón ya manda");
});

test("quien ensayó un rato antes ve igual la de verdad, aunque haya dejado el ensayo abierto o lo haya cerrado", async () => {
  for (const closes of [true, false]) {
    const pass = openPass({ passId: closes ? "AAAAAAAA" : "BBBBBBBB" });
    pass.night.newYear = { ...NIGHT, at: AT - 720_000, isRehearsal: true };
    await pass.to(-16, "ready");
    const rehearsed = twelveIn(await pass.to(-15, "live"));
    assert.ok(rehearsed);
    if (closes) rehearsed.props.onLeave();
    pass.night.newYear = NIGHT;
    assert.equal(twelveIn(await pass.to(-600, "ready")), undefined, "vuelve la credencial");
    assert.equal(twelveIn(await pass.to(-15, "live")).props.since, -15);
  }
});

test("un ensayo se ve aunque todavía no haya entrado nadie: se ensaya antes de la fiesta", async () => {
  const pass = openPass({ isInside: false, entered: 0 });
  pass.night.newYear = { ...NIGHT, isRehearsal: true };
  await pass.to(-100, "ready");
  const shown = twelveIn(await pass.to(-15, "live"));
  assert.equal(shown.props.since, -15);
  shown.props.onLeave();
  assert.equal(twelveIn(await pass.to(3, "live")), undefined);
});

/** El afiche en la pantalla, con el archivo ya hecho o sin él. */
function drawTwelve(file) {
  const layer = { canvas: {}, x: 0, y: 0, width: 1080, height: 1920 };
  const both = { dark: layer, lit: layer };
  const view = componente("components/pass/midnight/Twelve.tsx", {
    "@/i18n/client.tsx": { useT: () => (key) => dictionaries.es[key] },
    "@/components/scene/BrowserTint.tsx": { BrowserTint: "BrowserTint" },
    "@/components/scene/camera.ts": { isStill: () => false, tick() {} },
    "@/components/scene/person/hero/kit.tsx": { blend: (from) => from },
    "@/lib/open-dialog.ts": { openDialog() {} },
  });
  const layers = { digits: [{ gold: layer, hot: layer }], cloth: both, body: both, sparks: layer, title: layer, glint: layer, feet: 1600, hangs: 500, isSeated: false };
  Object.assign(globalThis, { innerWidth: 390, innerHeight: 844 });
  const drawn = nodes(view.render("Twelve", { layers, facts: layer, since: 20, isLate: true, clock: () => 20, year: 2027, file, onLeave() {} }));
  let closed = 0;
  drawn.find(({ type }) => type === "dialog").props.ref.current = { close: () => void closed++ };
  const words = ({ props }) => [props.children].flat().filter((child) => typeof child === "string").join("") || props["aria-label"];
  return { buttons: drawn.filter(({ type }) => type === "button"), words, closed: () => closed };
}

test("con el afiche a la vista se ve cómo volver al QR, al lado de «Compartir» y aunque el archivo no se haya podido hacer", () => {
  const { buttons, words, closed } = drawTwelve({ name: "rumbo.jpg" });
  // La primera es la pantalla entera, que devuelve el QR desde que empieza la cuenta
  assert.deepEqual(buttons.map(words), ["Mostrar mi QR", "Guardar", "Mostrar mi QR"]);
  buttons[0].props.onClick();
  buttons[2].props.onClick();
  assert.equal(closed(), 2);
  assert.deepEqual(drawTwelve(null).buttons.map(words), ["Mostrar mi QR", "Mostrar mi QR"]);
});

test("si este celular no puede, la credencial queda como siempre", async () => {
  const pass = openPass({ fails: true });
  await pass.to(-100, "ready");
  assert.equal(twelveIn(await pass.to(-15, "live")), undefined);
  assert.ok(!pass.log.includes("vuelve el QR"));
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { deviceMemory: 1 } });
  const small = openPass({ passId: "HGFEDCBA" });
  assert.equal(twelveIn(await small.to(-15, "live")), undefined);
  assert.ok(!small.log.includes("pinta"), "con tan poca memoria ni se intenta");
});

test("cuenta a los mismos que la pared: pregunta seguido el último minuto, calla a las doce, y el archivo lleva lo que se leyó", async () => {
  const pass = openPass();
  await pass.to(-100, "ready");
  const waits = pass.midnight.timers.filter(({ active }) => active).map(({ ms }) => Math.round(ms / 1000 - 100));
  assert.deepEqual(waits, [-60, -5, 4, 8]);
  await pass.to(-15, "live", { entered: 17 });
  assert.equal(pass.log.filter((what) => /somos/.test(what)).at(-1), "somos 17");
  pass.night.since = 9;
  const timer = pass.midnight.timers.find(({ active, ms }) => active && ms === 24_000);
  assert.ok(timer, "se arma nueve segundos después de las doce, cuando ya se sabe cuántos son");
  timer.fn();
  assert.equal(twelveIn(await pass.to(RESTS, "late")).props.file.count, "17");
  // A la una llega alguien más: el afiche de las doce no cambia
  assert.equal(twelveIn(await pass.to(3600, "late", { entered: 18 })).props.facts.together.count, "17");
});

test("lo que dice el afiche: con quién, dónde y cuándo, en los dos idiomas; un ensayo se nota y una muestra no dice que pasó", async () => {
  const said = async (props, night = {}) => {
    const pass = openPass(props);
    Object.assign(pass.night, night);
    await pass.to(-1, "live");
    assert.equal(pass.poster.current(), null, "antes de las doce se comparte la credencial");
    await pass.to(1, "live");
    return pass.poster.current();
  };
  assert.deepEqual(await said({}), {
    name: "Beto Mejía", joins: "en", title: "La puerta del 2027", year: 2027, together: { before: "Llegamos ", count: "15", after: "" },
    credit: "Basada en una noche real", where: "Santa Cruz de la Sierra, 31 de diciembre de 2026",
  });
  const english = await said({ lang: "en" });
  assert.deepEqual([english.joins, english.together, english.credit, english.where], ["in", { before: "", count: "15", after: " of us made it" }, "Based on a true night", "Santa Cruz de la Sierra, December 31, 2026"]);
  assert.equal((await said({}, { newYear: { ...NIGHT, isRehearsal: true } })).credit, "Ensayo");
  assert.equal((await said({ isSample: true })).credit, "");
  assert.equal((await said({ entered: 1 })).together, null);
  const words = ({ joins, together, credit }) => `${joins} ${together.before} ${together.after} ${credit} Compartir`.trim().split(/\s+/).length;
  assert.ok(words(await said({})) <= 20 && words(english) <= 20);
});

test("en ninguna parte de esto está el QR, el enlace de la credencial ni la dirección de la casa", () => {
  const code = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
  const folder = "../src/components/pass/midnight/";
  for (const name of readdirSync(new URL(folder, import.meta.url)).filter((name) => /\.tsx?$/.test(name))) assert.doesNotMatch(code(folder + name), /QrCode|useQr\(|accessKey|venue|location\.(?:href|search|pathname)/, name);
  const [, sent] = /const newYear = ([^;]+);/.exec(code("../src/app/p/[passId]/page.tsx"));
  assert.match(sent, /newYearOf\(event\) \|\| rehearsal !== null \? \{ startsAt, endsAt, place, rehearsal, now: Date\.now\(\) \} : undefined/, "en un evento que no cruza el año no viaja nada");
});
