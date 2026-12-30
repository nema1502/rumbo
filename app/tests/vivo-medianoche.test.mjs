// La medianoche de fin de año en la pared: sale sola en la fiesta que cruza el año, en ningún otro evento corre ni un reloj, no
// necesita la red, y quien abre la pantalla tarde ve la noche ya encendida. Y lo que se lee: el saludo, cuántas personas
// llegaron juntas, y nada más.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { componente } from "./lib/componente.mjs";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { aLaVista, dibujar } = await import("./lib/dibujar.mjs");
const { LANGS, makeT } = await import("../src/i18n/index.ts");
const { LiveIsland } = await import("../src/components/world/live/LiveIsland.tsx");
const { isMoment } = await import("../src/components/world/live/useMidnight.ts");
const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
const { DEFAULT_OPTIONS } = await import("../src/world/places.ts");

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const MIDNIGHT = Date.parse("2027-01-01T04:00:00Z");
const PARTY = { startsAt: "2027-01-01T01:00:00Z", endsAt: "2027-01-01T08:00:00Z", timezone: "America/La_Paz" };
const MEETUP = { startsAt: "2026-12-31T22:00:00Z", endsAt: "2027-01-01T03:50:00Z", timezone: "America/La_Paz" };

// ---------- La sala: un servidor, un aparato con su reloj, y una red que se puede caer ----------

const room = { now: 0, off: 0, slept: 0, isOnline: true, asked: 0 };
const real = { now: Date.now, steady: performance.now, fetch: globalThis.fetch };

beforeEach(() => {
  Object.assign(room, { now: MIDNIGHT - HOUR, off: 0, slept: 0, isOnline: true, asked: 0 });
  Date.now = () => room.now + room.off;
  performance.now = () => room.now - MIDNIGHT + 24 * HOUR - room.slept;
  globalThis.fetch = async (url) => {
    assert.equal(url, "/api/hora");
    room.asked++;
    if (!room.isOnline) throw new TypeError("fetch failed");
    return Response.json({ now: room.now });
  };
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = new EventTarget();
});
afterEach(() => {
  Object.assign(globalThis, { fetch: real.fetch });
  Date.now = real.now;
  performance.now = real.steady;
  delete globalThis.document;
  delete globalThis.window;
});

/** La pared abierta: `at` la lleva a un segundo, corriendo cada temporizador a su hora, y devuelve lo que toca. */
async function openWall({ event = PARTY, asked = null, isReady = true, opensAt = room.now } = {}) {
  room.now = opensAt;
  const wall = componente("components/world/live/useMidnight.ts");
  const props = { event, generatedAt: new Date(room.now).toISOString(), asked, isReady };
  const look = () => wall.render("useMidnight", props);
  const settle = async () => {
    look();
    for (let i = 0; i < 12; i++) await new Promise((done) => setImmediate(done));
    look();
    return look();
  };
  const at = async (instant) => {
    for (;;) {
      const due = wall.timers.filter(({ active, dueAt }) => active && dueAt <= instant).sort((a, b) => a.dueAt - b.dueAt)[0];
      if (!due) break;
      room.now = Math.max(room.now, due.dueAt);
      due.active = false;
      due.fn();
      look();
    }
    room.now = instant;
    return look();
  };
  // Cada temporizador sabe a qué hora le toca.
  const push = wall.timers.push.bind(wall.timers);
  wall.timers.push = (timer) => push(Object.assign(timer, { dueAt: room.now + timer.ms }));
  const now = await settle();
  return { now, at, look, settle, props, timers: wall.timers, close: () => wall.dispose() };
}

const says = (midnight) => midnight && [midnight.phase, midnight.count];

test("en la fiesta sale sola: el reloj chico, la cuenta, a oscuras, los fuegos y la noche dorada", async () => {
  const wall = await openWall({ opensAt: MIDNIGHT - 2 * HOUR });
  assert.equal(wall.now, null, "a las diez no hay nada que mostrar");
  assert.deepEqual(says(await wall.at(MIDNIGHT - 10 * MINUTE)), ["soon", 600]);
  assert.deepEqual(says(await wall.at(MIDNIGHT - 65 * SECOND)), ["soon", 65]);
  assert.deepEqual(says(await wall.at(MIDNIGHT - 60 * SECOND)), ["lastMinute", 60]);
  for (let count = 10; count >= 1; count--) assert.deepEqual(says(await wall.at(MIDNIGHT - count * SECOND + 1)), ["lastTen", count]);
  assert.equal((await wall.at(MIDNIGHT - 200)).phase, "dark");
  const twelve = await wall.at(MIDNIGHT);
  assert.deepEqual([twelve.phase, twelve.year, twelve.since()], ["fireworks", 2027, 0]);
  room.now += 2500;
  assert.equal(twelve.since(), 2.5, "los fuegos preguntan la hora en cada cuadro");
  assert.equal((await wall.at(MIDNIGHT + 41 * SECOND)).phase, "golden");
  assert.equal((await wall.at(MIDNIGHT + 3 * HOUR)).phase, "golden");
  assert.equal(await wall.at(Date.parse(PARTY.endsAt)), null, "terminó el evento");
  wall.close();
});

test("en cualquier otro evento no corre ni un reloj ni sale un pedido", async () => {
  const common = { startsAt: "2026-12-29T22:00:00Z", endsAt: "2026-12-30T02:00:00Z", timezone: "America/La_Paz" };
  for (const event of [MEETUP, common]) {
    const wall = await openWall({ event, opensAt: MIDNIGHT - 5 * MINUTE });
    assert.equal(wall.now, null);
    assert.equal(await wall.at(MIDNIGHT + 5 * MINUTE), null);
    assert.deepEqual([room.asked, wall.timers.length], [0, 0]);
    wall.close();
  }
});

test("si a las 23:58 se cae el wifi, la cuenta y los fuegos salen igual, con el reloj de la laptop corrido", async () => {
  room.off = -4 * MINUTE;
  const wall = await openWall({ opensAt: MIDNIGHT - 20 * MINUTE });
  await wall.at(MIDNIGHT - 2 * MINUTE);
  room.isOnline = false;
  window.dispatchEvent(new Event("online"));
  assert.deepEqual(says(await wall.at(MIDNIGHT - 3 * SECOND + 1)), ["lastTen", 3]);
  assert.equal((await wall.at(MIDNIGHT)).phase, "fireworks");
  wall.close();
});

test("quien abre la pantalla tarde no ve una cuenta vieja", async () => {
  for (const [late, expected] of [[-5 * SECOND, ["lastTen", 5]], [12 * SECOND, ["fireworks", 0]], [3 * MINUTE, ["golden", 0]]]) {
    const wall = await openWall({ opensAt: MIDNIGHT + late });
    assert.deepEqual(says(wall.now), expected);
    wall.close();
  }
});

test("una pestaña escondida, donde los temporizadores se atrasan, al volver muestra lo que va", async () => {
  const wall = await openWall({ opensAt: MIDNIGHT - 5 * MINUTE });
  document.hidden = true;
  room.now = MIDNIGHT + 1 * SECOND;
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(wall.look().phase, "fireworks");
  wall.close();
});

test("si a la laptop le corrigen la hora y después alguien tapa la pantalla un rato, la cuenta y las doce salen igual", async () => {
  for (const jump of [-HOUR, 50 * SECOND]) {
    for (const isOnline of [true, false]) {
      Object.assign(room, { off: 0, isOnline: true });
      const wall = await openWall({ opensAt: MIDNIGHT - 60 * SECOND });
      await wall.at(MIDNIGHT - 20 * SECOND);
      Object.assign(room, { off: jump, isOnline });
      await wall.at(MIDNIGHT - 12 * SECOND);
      const turn = (hidden) => {
        document.hidden = hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      };
      turn(true);
      room.now = MIDNIGHT - 9 * SECOND + 200;
      turn(false);
      assert.deepEqual(says(wall.look()), ["lastTen", 9], `${jump}, con señal: ${isOnline}`);
      await wall.settle();
      assert.deepEqual(says(await wall.at(MIDNIGHT - 4500)), ["lastTen", 5]);
      assert.equal((await wall.at(MIDNIGHT)).phase, "fireworks");
      wall.close();
    }
  }
});

test("si la laptop durmió con la tapa cerrada y nadie avisó, la pared vuelve a mirar apenas se mide la hora", async () => {
  const wall = await openWall({ opensAt: MIDNIGHT - 2 * HOUR });
  // Duerme casi dos horas: su temporizador, que iba por el tiempo despierta, saltaría a la una y pico.
  room.slept = 2 * HOUR - 7 * SECOND;
  room.now += room.slept;
  assert.equal(wall.look(), null, "todavía no lo sabe");
  window.dispatchEvent(new Event("online"));
  assert.deepEqual(says(await wall.settle()), ["lastTen", 7]);
  wall.close();
});

test("el ensayo arranca cuando la isla ya se ve, dice que es un ensayo, y después la pared vuelve a lo suyo", async () => {
  const wall = await openWall({ event: MEETUP, asked: "20", isReady: false, opensAt: MIDNIGHT - 5 * HOUR });
  assert.equal(wall.now, null);
  room.now += 4 * SECOND;
  wall.props.isReady = true;
  const start = room.now;
  const first = await wall.settle();
  assert.deepEqual([first.phase, first.count, first.isRehearsal, first.year], ["lastMinute", 20, true, 2027]);
  assert.deepEqual(says(await wall.at(start + 20 * SECOND)), ["fireworks", 0]);
  assert.equal((await wall.at(start + 65 * SECOND)).phase, "golden");
  assert.equal(await wall.at(start + 81 * SECOND), null);
  wall.close();
});

test("la pantalla de la pared no se apaga sola esa noche, y en otro evento no se le pide nada", async () => {
  const awake = { asked: 0, held: 0 };
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request: async () => (awake.asked++, awake.held++, { release: async () => void awake.held-- }) },
  });
  Object.assign(document, { visibilityState: "visible" });
  const wall = await openWall({ opensAt: MIDNIGHT - 3 * HOUR });
  await wall.settle();
  assert.equal(awake.held, 1, "desde que se abre, horas antes");
  await wall.at(MIDNIGHT + 2 * HOUR);
  await wall.settle();
  assert.deepEqual(awake, { asked: 1, held: 1 }, "sigue la misma hasta que termina la fiesta");
  await wall.at(Date.parse(PARTY.endsAt));
  await wall.settle();
  assert.equal(awake.held, 0);
  wall.close();
  const other = await openWall({ event: MEETUP, opensAt: MIDNIGHT - 3 * HOUR });
  await other.settle();
  assert.equal(awake.asked, 1);
  other.close();
  delete navigator.wakeLock;
});

test("un ensayo puesto en la dirección de la pared no le gana a las doce de verdad", async () => {
  const wall = await openWall({ asked: "20", opensAt: MIDNIGHT - 3 * MINUTE });
  assert.deepEqual([wall.now.phase, wall.now.isRehearsal], ["soon", false]);
  assert.equal((await wall.at(MIDNIGHT)).isRehearsal, false);
  wall.close();
});

// ---------- Lo que se lee ----------

const WORLD = { registered: 18, entered: 15, handed: { food: 9 }, stamps: 0, sponsor: null, vote: null, raffle: null, ended: false };
const LOOK = { theme: "orbit", accent: "yellow", emblem: "star", logoUrl: null };

function draw(lang, midnight, { entered = 15, notice = null } = {}) {
  const event = { slug: "x", name: "La puerta del 2027", place: "Santa Cruz", venue: null, ...PARTY };
  const world = { ...WORLD, entered };
  const scene = { kind: "live", isFinished: false, now: { world, served: [] }, clock: MIDNIGHT, time: "23:59", intro: "", idle: null, status: "En vivo", notice, controls: null, midnight };
  const island = { template: "meetup", look: LOOK, places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
  return dibujar(LiveIsland, { event, capacity: 20, island, scene, isWall: true, invite: null, onSettled() {} }, lang);
}
const during = (phase, since, extra = {}) => ({ phase, count: Math.max(0, Math.ceil(-since)), year: 2027, isRehearsal: false, since: () => since, ...extra });
/** Lo que queda a la vista de la medianoche: la hoja de estilos corre todo lo demás. */
const midnightText = (html) => aLaVista([...html.matchAll(/<(p|div) class="(?:mid-|world-greeting)[^"]*".*?<\/\1>/gs)].map(([piece]) => piece).join("")).join(" ");

test("a las doce se lee el saludo y cuántas personas llegaron juntas, y nada más", () => {
  assert.equal(midnightText(draw("es", during("fireworks", 12))), "Feliz Llegamos 15");
  assert.equal(midnightText(draw("en", during("fireworks", 12))), "Happy 15 of us made it");
  assert.equal(midnightText(draw("es", during("fireworks", 12), { entered: 1 })), "Feliz Llegó 1 persona");
  assert.equal(midnightText(draw("es", during("fireworks", 12), { entered: 0 })), "Feliz", "sin nadie adentro no se dice un cero");
  for (const lang of LANGS) assert.ok(draw(lang, during("fireworks", 12)).includes(makeT(lang)("mundo.anio.dicho", { anio: 2027 })), "y se escucha entero");
});

test("mientras se cuenta va el número solo, y en los diez minutos de antes un reloj chico al lado de la hora", () => {
  assert.equal(midnightText(draw("es", during("lastMinute", -42))), "42");
  assert.equal(midnightText(draw("es", during("lastTen", -7))), "7");
  assert.equal(midnightText(draw("es", during("dark", -0.2))), "");
  const soon = draw("es", during("soon", -545));
  assert.match(soon, /role="timer"[^>]*>9:05</);
  assert.doesNotMatch(soon, /data-moment|mid-count|mid-dusk|mid-bands/, "no molesta: la pared sigue como estaba");
  assert.ok(aLaVista(soon).includes("adentro"));
});

test("la pared pide dos cosas y se calla: abrir la credencial en los diez minutos de antes, y apagar la luz cuando empieza la cuenta", () => {
  for (const [lang, pass, lights] of [["es", "Abrí tu credencial", "Apaguen la luz"], ["en", "Open your pass", "Lights off"]]) {
    assert.ok(aLaVista(draw(lang, during("soon", -545))).includes(pass));
    assert.equal(midnightText(draw(lang, during("lastMinute", -59.5))), `60 ${lights}`);
    assert.equal(midnightText(draw(lang, during("lastMinute", -50.5))), `51 ${lights}`);
    // A los diez segundos quien lo leyó ya la apagó: queda el número.
    assert.equal(midnightText(draw(lang, during("lastMinute", -49.5))), "50");
    for (const [phase, since] of [["lastTen", -5], ["dark", -0.2], ["fireworks", 12], ["golden", 60]]) {
      const seen = aLaVista(draw(lang, during(phase, since)));
      assert.ok(!seen.includes(pass) && !seen.includes(lights), phase);
    }
  }
});

test("las cifras más pesadas ya están dibujadas cuando llega el diez, y mientras tanto ni se ven ni se leen", () => {
  const ahead = (html) => [...html.matchAll(/<p class="mid-count mid-ahead"[^>]*>/g)].map(([tag]) => tag);
  assert.deepEqual([-59.5, -57.5, -20].map((since) => ahead(draw("es", during("lastMinute", since))).length), [0, 1, 2], "de a una, con la cámara quieta");
  const drawn = ahead(draw("es", during("lastMinute", -20)));
  for (const tag of drawn) assert.match(tag, /data-phase="lastTen".*aria-hidden="true".*animation:none;opacity:0\.004/);
  for (const [phase, since] of [["lastTen", -9.5], ["dark", -0.2], ["fireworks", 3]]) assert.equal(ahead(draw("es", during(phase, since))).length, 0, phase);
});

test("con gente adentro el número va atrás de ellos y hay bandas de cine; sin nadie, la cuenta queda adelante de la isla", () => {
  const styleOf = (html, name) => new RegExp(`class="${name}"[^>]*style="([^"]*)"`).exec(html)[1];
  for (const [phase, since] of [["lastMinute", -20.5], ["lastTen", -4.5]]) {
    const together = draw("es", during(phase, since));
    assert.doesNotMatch(together, /data-alone/);
    assert.match(styleOf(together, "mid-bands"), new RegExp(`--since:${since}s`), "las bandas saben por qué segundo van");
    assert.match(together, new RegExp(`class="mid-count"[^>]*--left:${Math.ceil(-since)}`));
    const alone = draw("es", during(phase, since), { entered: 0 });
    assert.match(alone, /class="mid-count"[^>]*data-alone/);
    assert.doesNotMatch(alone, /mid-bands/);
  }
  // Quien abre la pantalla a los doce segundos encuentra las bandas donde van.
  assert.match(styleOf(draw("es", during("fireworks", 12)), "mid-bands"), /--since:12s/);
});

test("al pausar el día repetido, las bandas y lo que se lee se quedan en ese segundo; al seguir o volver atrás, van con la isla", () => {
  const island = { second: 9.5 };
  const wall = componente("components/world/live/useInStep.ts");
  const since = () => island.second;
  const { element, start } = wall.render("useInStep", since);
  assert.equal(start, 9.5);
  const band = { currentTime: 0, playState: "running", pause: () => (band.playState = "paused"), play: () => (band.playState = "running") };
  element.current = { getAnimations: ({ subtree }) => (subtree ? [band] : []) };
  /** Pasa un rato: `real` milisegundos para la animación, y la isla en ese segundo. */
  const pass = (real, second) => {
    if (band.playState === "running") band.currentTime += real;
    island.second = second;
    wall.intervals[0].fn();
  };
  pass(200, 9.7);
  pass(210, 9.9);
  assert.deepEqual([band.currentTime, band.playState], [410, "running"], "en vivo no se toca");
  pass(200, 9.9);
  for (let i = 0; i < 30; i++) pass(200, 9.9);
  assert.deepEqual([Math.round(band.currentTime), band.playState], [400, "paused"]);
  pass(200, 10.1);
  assert.equal(band.playState, "running");
  pass(200, 4);
  assert.equal(Math.round(band.currentTime), -5500, "volvió a antes de que apareciera");
  wall.dispose();
  assert.equal(wall.intervals[0].active, false);
});

test("un ensayo lo dice, en todos los momentos", () => {
  for (const [phase, since] of [["lastMinute", -20], ["lastTen", -3], ["fireworks", 5], ["golden", 50]]) {
    assert.ok(aLaVista(draw("es", during(phase, since, { isRehearsal: true }))).includes("Ensayo"), phase);
    assert.ok(!aLaVista(draw("es", during(phase, since))).includes("Ensayo"), phase);
  }
});

test("si no hay señal, el aviso espera a que terminen los fuegos", () => {
  const notice = "Sin señal desde las 23:58";
  for (const [phase, since] of [["lastMinute", -30], ["lastTen", -4], ["dark", -0.1], ["fireworks", 20]]) {
    assert.ok(isMoment(phase));
    const html = draw("es", during(phase, since), { notice });
    assert.doesNotMatch(html, /Sin señal|data-still/, phase);
  }
  for (const [phase, since] of [["soon", -300], ["golden", 100]]) assert.match(draw("es", during(phase, since), { notice }), /data-still.*Sin señal/s, phase);
});

test("sin medianoche, en la pared no queda ni rastro", () => {
  assert.doesNotMatch(draw("es", null), /mid-|data-midnight|data-moment|flat-lamps|flat-needle|flat-inside|flat-year|world-greeting/);
});

test("sin placa de video, el dibujo hace lo suyo: los focos que quedan, y desde las doce el oro, la aguja y el año", () => {
  const lamps = (html) => [...html.matchAll(/<g class="flat-lamps".*?<\/g>/gs)].reduce((sum, [group]) => sum + (/ d="([^"]*)"/.exec(group)[1].match(/M/g)?.length ?? 0), 0);
  assert.equal(lamps(draw("es", during("lastMinute", -60))), 60);
  assert.equal(lamps(draw("es", during("lastTen", -10))), 10);
  assert.equal(lamps(draw("es", during("lastTen", -1))), 1);
  assert.equal(lamps(draw("es", during("fireworks", 1))), 60);
  const lit = draw("es", during("golden", 60));
  assert.match(lit, /flat-needle/);
  assert.equal(lit.match(/class="flat-inside"/g).length, 15, "salta una figura por cada persona que entró");
  assert.equal(draw("es", during("fireworks", 1), { entered: 0 }).match(/class="flat-inside"/g), null);
});
