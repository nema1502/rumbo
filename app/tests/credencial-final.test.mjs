// Lo que pasa una sola vez en la credencial pasa cuando la persona la está mirando, y en orden: la escena de verdad (PassScene.tsx),
// con el reloj en la mano y la pestaña que se tapa y se destapa.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const listeners = new Set();
const page = {
  hidden: false,
  body: { getBoundingClientRect: () => ({ x: 0, y: 66, width: 390, height: 410 }) },
  addEventListener: (type, listener) => type === "visibilitychange" && listeners.add(listener),
  removeEventListener: (_, listener) => listeners.delete(listener),
};
Object.assign(globalThis, { document: page, matchMedia: () => ({ matches: false }), location: { hash: "" }, window: { scrollTo() {} }, innerWidth: 390, innerHeight: 844 });
/** La persona se va a otra pestaña, o vuelve. */
const cover = (hidden) => {
  page.hidden = hidden;
  for (const listener of [...listeners]) listener();
};
afterEach(() => {
  listeners.clear();
  page.hidden = false;
});

const LOOK = { theme: "orbit", accent: "orange", emblem: "code", logoUrl: null };
const VIEW = { pass: { id: "ABCDEFGH" }, person: { name: "Lía Cóndor" }, kind: "attendee", path: { look: LOOK, places: [], booths: null, team: null, vote: null, isOver: false } };
const STEP_IDS = ["door", "table", "sponsor", "vote", "report"];
/** La guía del evento de muestra con esos pasos hechos. El que sigue es el primero que falta. */
const tourWith = (...done) => {
  const next = STEP_IDS.find((id) => !done.includes(id));
  return { steps: STEP_IDS.map((id) => ({ id, href: "#", status: done.includes(id) ? "done" : id === next ? "now" : "later" })), isOver: next === undefined, seeReport() {} };
};

/** `litBefore`: lo que este navegador ya vio prendido, si la credencial se vuelve a abrir. */
function openPass({ tour = null, litBefore, ...state }) {
  const now = { benefits: [], ...state, tour };
  const scene = componente("components/pass/PassScene.tsx", {
    "@/components/scene/Big.tsx": { Big: "Big" },
    "@/components/scene/BigName.tsx": { BigName: "BigName" },
    "@/components/scene/Dial.tsx": { Dial: "Dial" },
    "@/components/scene/Person.tsx": { Person: "Person" },
    "@/components/scene/Scene.tsx": { Scene: ({ action, children }) => ({ type: "Scene", props: { children: [children, action] } }) },
    "@/components/scene/SceneBar.tsx": { SceneBar: "SceneBar" },
    "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => now },
    "@/components/evento/QrRotante.tsx": { useQr: () => ({ restaban: 12 }) },
    "@/components/world/path/usePassDay.ts": { usePassDay: (path) => ({ ...path, checkedIn: now.checkedIn, benefits: [], isCounted: false, cards: [] }) },
    "@/i18n/client.tsx": { useT: () => (key) => key },
    "@/world/FlatMap.tsx": { FlatMap: "FlatMap" },
    "./FlipButton.tsx": { FlipButton: "FlipButton" },
    "./PassAction.tsx": { PassAction: "PassAction" },
    "./PassFinale.tsx": { PassFinale: "PassFinale" },
    "./PassNews.tsx": { PassNews: "PassNews" },
    "./PassPlate.tsx": { PassPlate: "PassPlate" },
    "./SponsorCoin.tsx": { SponsorCoin: "SponsorCoin" },
    "./StepsList.tsx": { StepsList: "StepsList" },
    "./useActionFocus.ts": { useActionFocus() {} },
    "./useSampleTour.ts": { useSampleTour: () => now.tour, useLendPass() {}, useCloseFollow() {} },
  });
  const props = { view: VIEW, event: { id: "e", name: "Muestra", timezone: "America/La_Paz" }, grant: {}, litBefore };
  // Dos vueltas: la segunda ya tiene lo que anotó la primera.
  const draw = () => (scene.render("PassScene", props), scene.render("PassScene", props));
  const find = (type) => nodes(draw()).find((node) => node.type === type);
  draw();
  return {
    find,
    now: (change) => (Object.assign(now, change), draw()),
    lights: () => find("Dial").props.lights.map((light) => ({ off: ".", next: "o", on: "*" })[light]).join(""),
    isQrUp: () => draw().props["data-qr"] === "up",
    /** Pasa ese rato: corren los relojes que esperaban eso, si siguen puestos. Dice si había alguno. */
    async after(ms) {
      const due = scene.timers.filter((timer) => timer.active && timer.ms === ms);
      for (const timer of due) (timer.active = false), timer.fn();
      for (let i = 0; i < 9; i++) await Promise.resolve();
      draw();
      return due.length > 0;
    },
  };
}

const [SETTLES, EACH, CLOSES, LOOKS] = [1500, 760, 1100, 4000];
/** Del amanecer a quedar quieto: el QR en su lugar, el puente, los pies en el piso y la calma. */
const ARRIVES = [0, 300, 880, 1220];
const LATELY = { inside: 9, waiting: 3, place: 9, at: new Date().toISOString() };

test("el final espera a que la persona vuelva: cuatro luces, se prende la quinta, el aro se cierra y recién ahí se enciende todo", async () => {
  const pass = openPass({ checkedIn: true, tour: tourWith("door", "table", "sponsor", "vote") });
  await pass.after(SETTLES);
  assert.equal(pass.lights(), "****o");

  // Toca "Ver el informe", que se abre en otra pestaña y tapa esta.
  pass.now({ tour: tourWith(...STEP_IDS) });
  cover(true);
  assert.equal((await pass.after(EACH)) || (await pass.after(CLOSES)), false, "tapada, no corre ningún reloj");
  assert.equal(pass.lights(), "****o");
  assert.equal(pass.find("PassFinale"), undefined);

  cover(false);
  assert.equal(pass.lights(), "****o", "al volver todavía falta la última");
  assert.ok(await pass.after(EACH));
  assert.equal(pass.lights(), "*****");
  assert.equal(pass.find("PassFinale"), undefined, "primero se ve el aro cerrado");
  assert.ok(await pass.after(CLOSES));
  assert.ok(pass.find("PassFinale"));
});

test("si se la tapa justo cuando se cierra el aro, el final también espera", async () => {
  const pass = openPass({ checkedIn: true, tour: tourWith("door", "table", "sponsor", "vote") });
  await pass.after(SETTLES);
  pass.now({ tour: tourWith(...STEP_IDS) });
  await pass.after(EACH);
  cover(true);
  assert.equal(await pass.after(CLOSES), false);
  cover(false);
  assert.equal(pass.find("PassFinale"), undefined);
  assert.ok(await pass.after(CLOSES));
  assert.ok(pass.find("PassFinale"));
});

test("al volver con la puerta y la mesa hechas late una sola luz por vez, y la moneda sale cuando la persona ya está quieta", async () => {
  const pass = openPass({ checkedIn: false, tour: tourWith() });
  assert.equal(pass.lights(), "o....");
  pass.now({ checkedIn: true, arrival: LATELY, visit: { perPerson: 1, maxPeople: 100, path: "/pozo" }, tour: tourWith("door", "table", "sponsor") });
  assert.equal(pass.lights(), "o....", "las que esperan su turno están apagadas");

  const [seen, breath, lands, calm] = ARRIVES;
  for (const ms of [seen, breath, lands]) assert.ok(await pass.after(ms), `faltó esperar ${ms}`);
  assert.equal(pass.isQrUp(), false, "es el puente");
  assert.equal(pass.find("SponsorCoin"), undefined, "primero pisa");
  await pass.after(60);
  assert.equal(pass.lights(), "*o...");
  await pass.after(calm);
  assert.ok(pass.find("SponsorCoin"));
  await pass.after(EACH);
  assert.equal(pass.lights(), "**o..");
  await pass.after(EACH);
  assert.equal(pass.lights(), "***o.", "y al final late la del botón");
});

test("en una sola pestaña, volver es abrirla de nuevo: lo que pasó mientras tanto se prende a la vista, y recién ahí llega el final", async () => {
  const pass = openPass({ checkedIn: true, litBefore: STEP_IDS.slice(0, 4), tour: tourWith(...STEP_IDS) });
  assert.equal(pass.lights(), "****o");
  assert.equal(pass.find("PassFinale"), undefined);
  assert.ok(await pass.after(EACH));
  assert.equal(pass.lights(), "*****");
  assert.ok(await pass.after(CLOSES));
  assert.ok(pass.find("PassFinale"));
});

test("la moneda que cayó con la credencial cerrada cae al volver a abrirla, y la que ya se vio queda en su lugar", () => {
  const visit = { perPerson: 1, maxPeople: 100, path: "/pozo" };
  const isNew = (litBefore) => openPass({ checkedIn: true, visit, litBefore, tour: tourWith("door", "table", "sponsor") }).find("SponsorCoin").props.isNew;
  assert.deepEqual([isNew(["door", "table"]), isNew(["door", "table", "sponsor"]), isNew(undefined)], [true, false, false]);
});

const arriveAtRealEvent = async () => {
  const pass = openPass({ checkedIn: false });
  assert.ok(pass.isQrUp());
  pass.now({ checkedIn: true, arrival: { ...LATELY, at: new Date().toISOString() } });
  for (const ms of ARRIVES) assert.ok(await pass.after(ms), `faltó esperar ${ms}`);
  assert.equal(pass.isQrUp(), false);
  return pass;
};

test("en un evento de verdad el QR se levanta solo después de amanecer, o apenas la persona guarda el celular", async () => {
  const looking = await arriveAtRealEvent();
  assert.ok(await looking.after(LOOKS));
  assert.ok(looking.isQrUp());

  const pocketed = await arriveAtRealEvent();
  cover(true);
  assert.ok(pocketed.isQrUp(), "en la mesa que sigue ya está para mostrar");
});

test("si la persona ya lo movió, el QR queda como lo dejó", async () => {
  const pass = await arriveAtRealEvent();
  const { onFlip } = pass.find("FlipButton").props;
  onFlip();
  assert.ok(pass.isQrUp());
  pass.find("FlipButton").props.onFlip();
  await pass.after(LOOKS);
  assert.equal(pass.isQrUp(), false);
});

test("en el evento de muestra el QR se queda de puente: con el botón se sigue", async () => {
  const pass = openPass({ checkedIn: false, tour: tourWith() });
  pass.now({ checkedIn: true, arrival: LATELY, tour: tourWith("door") });
  for (const ms of ARRIVES) await pass.after(ms);
  assert.equal(await pass.after(LOOKS), false);
  assert.equal(pass.isQrUp(), false);
});

// ---------- Lo que solo sabe este navegador ----------

test("apenas el voto cuenta, su paso queda hecho: el botón no sigue diciendo Votar hasta la próxima consulta", () => {
  const PASS = "ABCDEFGH";
  const stored = new Map();
  globalThis.localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) };
  const table = { code: "M", benefitId: "shirt", name: "Polera" };
  const guide = { stations: [{ code: "P", benefitId: null, name: "" }, table], sponsor: { path: "/pozo", perPerson: 1, place: 9, closed: null }, ballot: "v1", report: "/informe" };
  /** La credencial no vuelve a preguntar: `consulta` es siempre la misma. */
  const state = { checkedIn: true, benefits: [{ id: "shirt", redeemed: true }], guide, consulta: 1 };
  let news = { vote: { progress: "open", ballotId: "v1" } };
  const tour = componente("components/pass/useSampleTour.ts", {
    "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => state },
    "@/components/world/path/card-news.ts": { useCardNews: () => news },
  });
  const look = () => (tour.render("useSampleTour", { passId: PASS }), tour.render("useSampleTour", { passId: PASS }));
  const done = () => look().steps.filter(({ status }) => status === "done").map(({ id }) => id);
  assert.deepEqual(done(), ["door", "table", "sponsor"]);

  stored.set(`rumbo.voto.v1.v1.${PASS}`, JSON.stringify({ voted: true }));
  news = { vote: { progress: "voted" } };
  assert.deepEqual(done(), ["door", "table", "sponsor", "vote"]);
  assert.deepEqual([look().table, look().perPerson], ["Polera", 1], "lo que nombran los pasos");
});
