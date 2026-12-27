// La escena de la credencial, en lo que decide: qué luces del aro están prendidas, cuál es el único botón, y cuándo amanece.
// Todo sale de lo que ya pasó. Sin navegador.
import assert from "node:assert/strict";
import { test } from "node:test";

const { doorLight, glowFrom, glowOf, guideLights, justEntered, pathLights, stepToDo } = await import("../src/components/pass/day.ts");
const { pathOf } = await import("../src/components/world/path/stops.ts");
const { guideSteps } = await import("../src/lib/guia-muestra.ts");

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

test("las cinco luces se prenden con lo que pasó, y late la que sigue", () => {
  assert.equal(lights(), "next off off off off");
  assert.equal(lights({ checkedIn: true }), "on next next off off", "el auspicio late mientras cuenta");
  assert.equal(lights({ checkedIn: true, benefits: SHIRT }, COUNTED), "on on on next off");
  assert.equal(lights({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }, COUNTED), "on on on on on");
});

test("si la visita no contó para el auspicio, su luz queda apagada", () => {
  const missed = { sponsor: { ...GUIDE.sponsor, closed: "missed" } };
  assert.equal(lights({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }, missed), "on on off on on");
});

test("hay un solo botón: el paso que toca, después el que ya se puede hacer, y esperando, ninguno", () => {
  const button = (...args) => stepToDo(steps(...args))?.id ?? null;
  assert.equal(button(), "door");
  assert.equal(button({ checkedIn: true }), "table");
  assert.equal(button({ checkedIn: true, benefits: SHIRT }), "vote");
  assert.equal(button({ checkedIn: true, benefits: SHIRT }, { ballot: null }), "report");
  assert.equal(button({ checkedIn: true, benefits: SHIRT, voted: true, reportSeen: true }), null, "falta que el auspicio cuente, y eso no se toca");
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

test("el aura crece con cada luz prendida, y con tres ya está entera", () => {
  assert.deepEqual([0, 1, 2, 3, 5].map((n) => glowOf(Array(n).fill("on"))), [0, 2, 3, 4, 4]);
  assert.equal(glowOf(["next", "off"]), 0, "sin haber hecho nada no hay aura");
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
