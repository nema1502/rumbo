// El sonido de la pared, del lado de la página: lo prende el primer toque, lo callan un botón y la tecla M, el aparato se acuerda, en un
// celular arranca callado, y en un evento que no cruza el año no hay nada de esto. Y "El día otra vez" de la fiesta: se abre con su
// nombre, sin decir la dirección, y su barra se va sola.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { aLaVista, dibujar } = await import("./lib/dibujar.mjs");
const { SoundSwitch } = await import("../src/components/world/live/useWallSound.ts");
const { LiveIsland } = await import("../src/components/world/live/LiveIsland.tsx");
const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
const { DEFAULT_OPTIONS } = await import("../src/world/places.ts");

const PARTY = { startsAt: "2027-01-01T01:00:00Z", endsAt: "2027-01-01T08:00:00Z", timezone: "America/La_Paz" };
const MEETUP = { startsAt: "2026-12-31T22:00:00Z", endsAt: "2027-01-01T03:50:00Z", timezone: "America/La_Paz" };

// ---------- Un navegador que no deja sonar hasta que alguien toca ----------

class Knot {
  gain = { value: 1, moves: [], setValueAtTime() {}, linearRampToValueAtTime(value, at) { this.moves.push([value, at]); }, setTargetAtTime() {}, cancelScheduledValues() {} };
  connect(other) { return other; }
}
const KNOTS = ["GainNode", "BiquadFilterNode", "DynamicsCompressorNode", "WaveShaperNode", "ConvolverNode", "StereoPannerNode"];
const page = { opened: [], played: 0, kept: new Map() };

class FakeAudio extends EventTarget {
  state = "suspended";
  currentTime = 0;
  destination = {};
  constructor() { super(); page.opened.push(this); }
  createGain() { return new Knot(); }
  createBuffer(channels, length) { const sides = Array.from({ length: channels }, () => new Float32Array(length)); return { numberOfChannels: channels, duration: length / 48_000, getChannelData: (i) => sides[i], copyToChannel() {} }; }
  async resume() { this.state = "running"; this.dispatchEvent(new Event("statechange")); }
  async suspend() { this.state = "suspended"; }
  async close() { this.state = "closed"; }
}

beforeEach(() => {
  Object.assign(page, { opened: [], played: 0, kept: new Map() });
  globalThis.window = Object.assign(new EventTarget(), { innerWidth: 1280, AudioContext: FakeAudio });
  Object.assign(globalThis, { AudioContext: FakeAudio, Element: class {}, localStorage: { getItem: (key) => page.kept.get(key) ?? null, setItem: (key, value) => page.kept.set(key, value), removeItem: (key) => page.kept.delete(key) } });
  for (const name of KNOTS) globalThis[name] = Knot;
  globalThis.AudioBufferSourceNode = class extends Knot { constructor(_ctx, { loop }) { super(); this.loop = loop; } start() { page.played += this.loop ? 0 : 1; } stop() {} };
});
afterEach(() => {
  for (const name of ["window", "AudioContext", "Element", "localStorage", "AudioBufferSourceNode", ...KNOTS]) delete globalThis[name];
});

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done)); };
const press = (key, target = window, more = {}) => window.dispatchEvent(Object.assign(new Event("keydown"), { key, ...more }, target === window ? {} : { target }));
/** Una pared recién abierta. */
async function open({ width = 1280, isRehearsal = false } = {}) {
  window.innerWidth = width;
  const sound = new SoundSwitch();
  const leave = sound.arrive({ since: () => -Infinity, second: () => -Infinity, isStill: () => false, goesUp: () => true }, isRehearsal);
  await settle();
  return { sound, leave, now: () => sound.look() };
}

test("el primer toque en cualquier parte lo prende, y le contesta una copa: una sola", async () => {
  const wall = await open();
  assert.equal(wall.now(), "waiting");
  assert.equal(page.played, 0);
  window.dispatchEvent(new Event("click"));
  await settle();
  assert.deepEqual([wall.now(), page.played, page.opened.length], ["on", 1, 1]);
  window.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(page.played, 1, "los toques que siguen son de la pared");
  wall.leave();
});

test("en plena cuenta un toque lo prende, pero no suena ninguna copa encima", async () => {
  const wall = await open();
  wall.sound.run(false, false);
  window.dispatchEvent(new Event("click"));
  await settle();
  assert.deepEqual([wall.now(), page.played], ["on", 0]);
  wall.leave();
});

test("la tecla M lo calla y lo prende, y al recargar el aparato se acuerda", async () => {
  const wall = await open();
  press("a");
  await settle();
  assert.equal(wall.now(), "on", "una tecla también es un toque");
  press("M");
  assert.equal(wall.now(), "muted");
  assert.equal(page.kept.get("rumbo.sonido"), "off");
  wall.leave();
  assert.equal(page.opened[0].state, "closed", "al irse, suelta el parlante");

  page.opened.length = 0;
  const again = await open();
  assert.deepEqual([again.now(), page.opened.length], ["muted", 0], "callado, ni se abre el parlante ni se baja nada");
  window.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(again.now(), "muted", "un toque en la pared no le gana a lo que se eligió");
  press("m");
  await settle();
  assert.deepEqual([again.now(), page.kept.get("rumbo.sonido")], ["on", "on"]);
  again.leave();
});

test("lo que se elige en un ensayo no queda: quien la calla de noche no deja muda la pared el día de la fiesta", async () => {
  const rehearsal = await open({ isRehearsal: true });
  for (const [presses, state] of [["m", "on"], ["m", "muted"]]) {
    press(presses);
    await settle();
    assert.equal(rehearsal.now(), state);
  }
  assert.equal(page.kept.size, 0);
  rehearsal.leave();
  const night = await open();
  assert.equal(night.now(), "waiting", "el primer toque la prende, como siempre");
  night.leave();
  // Lo que ya se había elegido fuera de un ensayo vale también en uno
  page.kept.set("rumbo.sonido", "off");
  const again = await open({ isRehearsal: true });
  assert.equal(again.now(), "muted");
  again.leave();
});

test("tocar M dos veces repite la copa de prueba", async () => {
  const wall = await open();
  window.dispatchEvent(new Event("click"));
  await settle();
  press("m");
  press("m");
  await settle();
  assert.deepEqual([wall.now(), page.played], ["on", 2]);
  wall.leave();
});

test("no confunde una tecla con un toque: ni Tab, ni Escape, ni un atajo del navegador", async () => {
  const wall = await open();
  for (const [key, more] of [["Tab"], ["Escape"], ["r", { ctrlKey: true }], ["m", { metaKey: true }], ["m", { repeat: true }]]) press(key, window, more);
  await settle();
  assert.equal(wall.now(), "waiting");
  wall.leave();
  press("m");
  assert.equal(wall.now(), "none", "y al salir de la pared ya no escucha nada");
});

test("en un celular arranca callado, y suena si alguien lo pide", async () => {
  const phone = await open({ width: 390 });
  window.dispatchEvent(new Event("click"));
  await settle();
  assert.deepEqual([phone.now(), page.opened.length], ["muted", 0]);
  phone.sound.toggle();
  await settle();
  assert.equal(phone.now(), "on");
  phone.leave();
});

test("quien toca se baja aparte, y recién en una noche que lo necesita", () => {
  const read = (name) => readFileSync(new URL(`../src/components/world/live/${name}`, import.meta.url), "utf8");
  for (const name of ["useWallSound.ts", "LiveIsland.tsx", "SoundButton.tsx", "useLiveNow.tsx", "DayTitle.tsx"]) {
    assert.doesNotMatch(read(name), /^import (?!type)[^;]*world\/sound\//m, name);
  }
  assert.match(read("useWallSound.ts"), /import\("@\/world\/sound\/player\.ts"\)/);
});

// ---------- El día otra vez ----------

const WORLD = { registered: 18, entered: 0, handed: {}, stamps: 0, sponsor: null, vote: null, raffle: null, ended: false };
const LOOK = { theme: "orbit", accent: "yellow", emblem: "star", logoUrl: null };

/** El día repetido, en ese segundo. */
function drawDay(second, { lang = "es", times = PARTY } = {}) {
  const event = { slug: "x", name: "La puerta del 2027", place: "Santa Cruz de la Sierra", venue: "Calle de alguien 123", ...times };
  const day = { second, now: () => second, isPlaying: true, isRunning: true, isOver: false, toggle() {}, seek() {}, jump() {} };
  const scene = { kind: "day", isFinished: false, now: { world: WORLD, served: [] }, clock: Date.parse(times.startsAt), time: "21:11", intro: "", idle: null, status: null, notice: null, controls: null, midnight: null, day };
  const island = { template: "meetup", look: LOOK, places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
  return dibujar(LiveIsland, { event, capacity: 20, island, scene, isWall: true, invite: null, onSettled() {} }, lang);
}
const titleOf = (html) => /<div class="day-title".*?<\/div>/s.exec(html)?.[0] ?? null;

test("la fiesta que cruzó el año se abre con su nombre, la ciudad y el día, y nunca con la dirección", () => {
  const read = (lang) => titleOf(drawDay(0.4, { lang })).replace(/<[^>]+>/g, "|").split("|").filter(Boolean);
  assert.deepEqual(read("es"), ["La puerta del 2027", "Santa Cruz de la Sierra, 31 de diciembre de 2026"]);
  assert.deepEqual(read("en"), ["La puerta del 2027", "Santa Cruz de la Sierra, December 31, 2026"]);
  assert.doesNotMatch(drawDay(0.4), /Calle de alguien/);
  assert.match(titleOf(drawDay(1.8)), /--late:-1\.8s/, "quien cae en el medio la encuentra abriéndose");
});

test("a los tres segundos la puerta ya no está, y en un evento que no cruzó el año no la hay nunca", () => {
  assert.equal(titleOf(drawDay(3)), null);
  for (const second of [0, 1.8]) assert.equal(titleOf(drawDay(second, { times: MEETUP })), null);
});

test("la barra del día se va sola mientras corre: en pausa, al terminar o en un día cualquiera, se queda", () => {
  const { render } = componente("components/world/live/DayPlayer.tsx", {
    "./useQuietScreen.ts": { useIdle: () => true },
    "./SoundButton.tsx": { SoundInBar: "SoundInBar" },
    "@/i18n/client.tsx": { useT: () => (key) => key },
    "@/world/icons.tsx": { Icon: "Icon" },
  });
  const isHidden = (player, hides = true) =>
    nodes(render("DayPlayer", { replay: { seconds: 60, moments: [] }, player: { second: 10, isPlaying: true, isOver: false, ...player }, theme: "orbit", time: "21:11", isRunning: false, hides, onLeave() {} }))[0].props["data-hidden"] === true;
  assert.equal(isHidden({}), true);
  assert.equal(isHidden({ isPlaying: false }), false);
  assert.equal(isHidden({ isPlaying: false, isOver: true }), false);
  assert.equal(isHidden({}, false), false);
});

/** Lo que esta página dibuja con React de mentira, sin la isla ni el sonido de verdad. */
const STUBS = {
  "@/i18n/client.tsx": { useT: () => (key) => key, useLang: () => "es" },
  "@/world/World.tsx": { World: "World", skyLight: () => "night" },
  "@/world/icons.tsx": { Icon: "Icon" },
  "@/world/useWorldEngine.ts": { useStill: () => false },
  "./useQuietScreen.ts": { useIdle: () => true },
};
const soundIs = (state, person = () => {}) => ({ "./useWallSound.ts": { useWallSound: () => ({ person }), useSound: () => ({ state, toggle() {} }) } });

test("la aguja se oye girar solo donde la cámara sube a mirarla: con alguien adentro, y con la isla en 3D", async (t) => {
  t.after(() => delete globalThis.document);
  const goesUp = async (entered, isDrawnByEngine) => {
    let hours = null;
    class WallPlayer { constructor(_ctx, given) { hours = given; } prepare() {} run() {} look() {} close() {} }
    globalThis.document = { querySelector: (what) => (what === ".world[data-engine='on']" && isDrawnByEngine ? {} : null) };
    const event = { slug: "x", name: "La puerta del 2027", place: "Santa Cruz", ...PARTY };
    const scene = { kind: "live", isFinished: false, now: { world: { ...WORLD, entered }, served: [] }, clock: 0, time: "", intro: "", idle: null, status: null, notice: null, controls: null, midnight: null, day: null };
    const island = { template: "meetup", look: LOOK, places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
    const wall = componente("components/world/live/LiveIsland.tsx", { ...STUBS, "@/world/sound/player.ts": { WallPlayer }, "./DayTitle.tsx": { DayTitle: "DayTitle" } });
    wall.render("LiveIsland", { event, capacity: 20, island, scene, isWall: true, invite: null, onSettled() {} });
    await settle();
    const answer = hours.goesUp();
    wall.dispose();
    return answer;
  };
  assert.deepEqual([await goesUp(3, true), await goesUp(0, true), await goesUp(3, false)], [true, false, false]);
});

test("al terminar, los papelitos de colores no caen sobre la noche de negro y oro", () => {
  const party = (midnight) => {
    const event = { slug: "x", name: "La puerta del 2027", place: "Santa Cruz", venue: null, ...PARTY };
    const scene = { kind: "day", isFinished: true, now: { world: { ...WORLD, ended: true }, served: [] }, clock: 0, time: "", intro: "", idle: null, status: null, notice: null, controls: null, midnight, day: null };
    const island = { template: "meetup", look: LOOK, places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
    const page = componente("components/world/live/LiveIsland.tsx", { ...STUBS, ...soundIs("none"), "./Ending.tsx": { Ending: "Ending" }, "./DayTitle.tsx": { DayTitle: "DayTitle" } });
    const tree = page.render("LiveIsland", { event, capacity: 20, island, scene, isWall: true, invite: null, onSettled() {} });
    return nodes(tree).find(({ type }) => type === "World").props.party;
  };
  assert.equal(party({ phase: "golden", count: 0, year: 2027, isRehearsal: false, since: () => 55 }), false);
  assert.equal(party(null), true, "en cualquier otro evento caen como siempre");
});

test("se oye entrar a la gente en el día repetido, y en el vivo no: ahí entra de verdad", () => {
  const heard = (kind) => {
    const totals = [];
    const event = { slug: "x", name: "La puerta del 2027", place: "Santa Cruz", venue: null, ...PARTY };
    const scene = { kind, isFinished: false, now: { world: WORLD, served: [] }, clock: 0, time: "", intro: "", idle: null, status: null, notice: null, controls: null, midnight: null, day: null };
    const island = { template: "meetup", look: LOOK, places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
    const page = componente("components/world/live/LiveIsland.tsx", { ...STUBS, ...soundIs("on", (total) => totals.push(total)), "./DayTitle.tsx": { DayTitle: "DayTitle" } });
    const tree = page.render("LiveIsland", { event, capacity: 20, island, scene, isWall: true, invite: null, onSettled() {} });
    nodes(tree).find(({ type }) => type === "World").props.onNews({ kind: "entered", total: 3 });
    return totals;
  };
  assert.deepEqual([heard("day"), heard("live")], [[3], []]);
});

test("a quien abre el día repetido con un enlace se le ofrece el sonido, hasta que empieza la cuenta", () => {
  const offers = (midnight, day) => {
    const event = { slug: "x", name: "La puerta del 2027", place: "Santa Cruz", venue: null, ...PARTY };
    const scene = { kind: day ? "day" : "live", isFinished: false, now: { world: WORLD, served: [] }, clock: 0, time: "", intro: "", idle: null, status: null, notice: null, controls: null, midnight, day };
    const island = { template: "meetup", look: LOOK, places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
    const page = componente("components/world/live/LiveIsland.tsx", { ...STUBS, ...soundIs("waiting"), "./DayTitle.tsx": { DayTitle: "DayTitle" }, "./Midnight.tsx": { MidnightLayer: "MidnightLayer", RehearsalTag: "RehearsalTag", SmallClock: "SmallClock" } });
    return nodes(page.render("LiveIsland", { event, capacity: 20, island, scene, isWall: true, invite: null, onSettled() {} })).some(({ props }) => props?.className === "sound-offer");
  };
  const day = { second: 9, now: () => 9, isPlaying: true, isRunning: true, isOver: false };
  assert.equal(offers(null, day), true);
  assert.equal(offers({ phase: "lastTen", count: 5, year: 2027, isRehearsal: false, since: () => -5 }, day), false);
  assert.equal(offers(null, null), false, "en el vivo va al lado del reloj");
});

test("mientras no va a sonar nada, el sonido se ofrece al lado del reloj, también si alguien la calló otro día; en la esquina, solo hasta los últimos diez", () => {
  const draw = (state, name, props = {}) => nodes(componente("components/world/live/SoundButton.tsx", { ...STUBS, ...soundIs(state) }).render(name, props));
  assert.ok(draw("waiting", "SoundInvite").some(({ type }) => type === "button"));
  for (const state of ["none", "on", "muted"]) assert.deepEqual(draw(state, "SoundInvite"), [], state);
  for (const [state, isOffered] of [["none", false], ["on", false], ["waiting", true], ["muted", true]]) assert.equal(draw(state, "SoundInvite", { evenMuted: true }).length > 0, isOffered, `${state}, al lado del reloj`);
  const corner = (state, isEarly) => draw(state, "SoundInCorner", { isEarly })[0]?.props["data-hidden"];
  assert.equal(corner("waiting", true), undefined, "espera a la vista");
  for (const [state, isEarly] of [["waiting", false], ["on", true], ["muted", true]]) assert.equal(corner(state, isEarly), true, `${state}: sale con el ratón`);
  assert.deepEqual(draw("none", "SoundInCorner", { isEarly: true }), []);
});
