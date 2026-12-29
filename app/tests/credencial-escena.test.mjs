// La escena de la credencial, en lo que decide: qué luces del aro están prendidas, cuál es el único botón, y cuándo amanece.
// Todo sale de lo que ya pasó. Sin navegador.
import assert from "node:assert/strict";
import { test } from "node:test";

const { doorLight, glowFrom, glowOf, guideLights, justEntered, pathLights, stepToDo } = await import("../src/components/pass/day.ts");
const { pathOf } = await import("../src/components/world/path/stops.ts");
const { guideSteps } = await import("../src/lib/guia-muestra.ts");
const { nameOnPlate } = await import("../src/components/pass/glow/layout.ts");
const { lettersOn, lightOf, skyAt } = await import("../src/components/pass/glow/sky.ts");
const { partOf } = await import("../src/components/scene/hour.ts");
const { isNightCookie, lightCookie, litInCookie } = await import("../src/lib/luz-credencial.ts");
const { ACCENTS } = await import("../src/world/flat/palette.ts");

const GUIDE = {
  stations: [{ code: "P", benefitId: null, name: "" }, { code: "M", benefitId: "shirt", name: "T-shirt" }],
  sponsor: { path: "/pozo/C/1", perPerson: 1, place: null, closed: null },
  ballot: "v1",
  report: "/informe/x",
};
const NOTHING = { checkedIn: false, benefits: [{ id: "shirt", redeemed: false }], voted: false, reportSeen: false };
const steps = (done = {}, guide = {}) => guideSteps({ ...GUIDE, ...guide }, { ...NOTHING, ...done });
const lights = (...args) => guideLights(steps(...args)).join(" ");
const SHIRT = [{ id: "shirt", redeemed: true }];
const COUNTED = { sponsor: { ...GUIDE.sponsor, place: 9 } };

// ---------- Las cinco luces ----------

test("las cinco luces se prenden con lo que pasó, y late una sola: la que sigue", () => {
  assert.equal(lights(), "next off off off off");
  assert.equal(lights({ checkedIn: true }), "on next off off off", "mientras el auspicio cuenta late la fuente de la isla, y no su luz");
  assert.equal(lights({ checkedIn: true, benefits: SHIRT }, COUNTED), "on on on next off");
  assert.equal(lights({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }), "on on next on on", "si solo falta el auspicio, la suya");
  assert.equal(lights({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }, COUNTED), "on on on on on");
});

test("si la visita no contó para el auspicio, su luz queda apagada", () => {
  const missed = { sponsor: { ...GUIDE.sponsor, closed: "missed" } };
  assert.equal(lights({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }, missed), "on on off on on");
});

test("hay un solo botón, y siempre hay uno: el paso que toca, el que ya se puede hacer, o ir a ver cómo cuenta el auspicio", () => {
  const button = (...args) => stepToDo(steps(...args))?.id ?? null;
  assert.equal(button(), "door");
  assert.equal(button({ checkedIn: true }), "table");
  assert.equal(button({ checkedIn: true, benefits: SHIRT }), "vote");
  assert.equal(button({ checkedIn: true, benefits: SHIRT }, { ballot: null }), "report");
  assert.equal(button({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }), "sponsor", "falta solo que cuente: su botón es el de la luz que late");
  assert.equal(button({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }, COUNTED), null, "con todo hecho, el final");
});

// ---------- En los demás eventos ----------

const benefit = (place, redeemed = false) => ({ id: place, name: place, kind: "other", station: null, state: "pendiente", redeemed, inDraw: false, place });
const day = (more) => ({ checkedIn: false, isCounted: false, benefits: [], booths: null, team: null, vote: null, isOver: false, cards: [], ...more });

test("en un evento cualquiera hay una luz por cada lugar que le toca, y las prendidas van juntas", () => {
  const benefits = [benefit("food"), benefit("coffee", true), { ...benefit("raffle"), kind: "prize", inDraw: true }];
  assert.deepEqual(pathLights(pathOf(day({ benefits: benefits.map((b) => ({ ...b, redeemed: false })) }))), ["next", "off", "off"], "el sorteo no lleva luz");
  assert.deepEqual(pathLights(pathOf(day({ checkedIn: true, benefits }))), ["on", "on", "next"]);
  assert.deepEqual([doorLight(false), doorLight(true)], [["next"], ["on"]]);
});

test("el resplandor crece con cada luz prendida, y con tres ya está entero", () => {
  assert.deepEqual([0, 1, 2, 3, 5].map((n) => glowOf(Array(n).fill("on"))), [0, 2, 3, 4, 4]);
  assert.equal(glowOf(["next", "off"]), 0, "sin haber hecho nada no hay resplandor");
});

test("el puente cae solo si la puerta la leyó recién: más tarde, puede estar mostrando el QR en una mesa", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  assert.equal(justEntered("2026-12-27T11:59:30Z", now), true);
  assert.equal(justEntered("2026-12-27T11:40:00Z", now), false);
  assert.equal(justEntered(null, now), false, "una entrada sin hora no es recién");
});

test("el marco del final se enciende solo con lo que hizo", () => {
  const benefits = [benefit("food", true), benefit("shirts")];
  assert.deepEqual(glowFrom(day({ benefits, vote: { progress: "voted" } }), "attendee"), [0, 0, 0, 0, 0], "sin haber entrado no se enciende nada");
  assert.deepEqual(glowFrom(day({ checkedIn: true }), "attendee"), [1, 0, 0, 0, 0]);
  assert.deepEqual(glowFrom(day({ checkedIn: true, benefits, booths: { visited: 1, goal: 4 } }), "attendee"), [1, 1, 0.25, 0, 0]);
  assert.deepEqual(glowFrom(day({ checkedIn: true, vote: { progress: "voted" }, booths: { visited: 5, goal: 4 } }), "volunteer"), [1, 0, 1, 1, 1]);
});

// ---------- Lo que se lee en el final ----------

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test("a cualquier hora se lee lo que va sobre el cielo, y con cualquier color, lo que va sobre el arcoíris", () => {
  for (const hour of [0, 5.4, 5.5, 8.5, 12, 16.9, 17, 18.9, 19, 23.9]) {
    const ink = lightOf(hour) === "night" ? "#fff7ec" : "#0f1c2e";
    assert.ok(contrast(ink, skyAt(hour)[0]) >= 4.5, `a las ${hour}`);
  }
  for (const accent of Object.keys(ACCENTS)) {
    const { ink, edge } = lettersOn(accent);
    assert.ok(contrast(ink, edge) >= 7, accent);
  }
});

test("el final tiene la luz de las escenas: amanece y anochece cuando ellas", () => {
  for (let hour = 0; hour < 24; hour += 0.5) assert.equal(lightOf(hour), partOf(hour) === "dawn" ? "day" : partOf(hour), `a las ${hour}`);
  assert.equal(new Set([7, 10, 14, 18, 22].map((hour) => skyAt(hour)[0])).size, 5, "cada parte del día, su cielo, y la tarde el suyo");
});

test("un nombre largo va en dos renglones parejos, sin perder una letra, y uno corto en uno", () => {
  assert.deepEqual(nameOnPlate("Lía Cóndor"), { lines: ["Lía Cóndor"], size: 30 });
  const long = "María Fernanda Gutiérrez de la Vega Aramayo";
  const { lines, size } = nameOnPlate(long);
  assert.deepEqual([lines.length, lines.join(" ")], [2, long]);
  assert.ok(size >= 14 && size <= 23, String(size));
  assert.equal(nameOnPlate("Wolfeschlegelsteinhausenbergerdorff").lines.length, 1, "sin un espacio no hay por dónde partirlo");
});

// ---------- Amanece una sola vez ----------

test("la luz con que quedó la recuerda este navegador, solo para esa credencial", () => {
  const [night, day] = [lightCookie("ABCDEFGH", false), lightCookie("ABCDEFGH", true)];
  for (const cookie of [night, day]) assert.match(cookie, /path=\/p\/ABCDEFGH(;|$)/i);
  const valueOf = (cookie) => cookie.split(";")[0].split("=")[1];
  assert.deepEqual([valueOf(night), valueOf(day), undefined].map(isNightCookie), [true, false, false], "sin nada guardado no amanece de nuevo");

  const withLights = valueOf(lightCookie("ABCDEFGH", true, ["door", "table"]));
  assert.deepEqual([isNightCookie(withLights), litInCookie(withLights)], [false, ["door", "table"]]);
  assert.deepEqual([valueOf(night), valueOf(day), undefined, valueOf(lightCookie("ABCDEFGH", false, ["door"]))].map(litInCookie), Array(4).fill(undefined), "si no se sabe cuáles vio, ninguna es nueva");
});
