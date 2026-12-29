import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { lookOf } from "../src/components/scene/person/look.ts";
import { Crowd } from "../src/world/engine/crowd/crowd.ts";
import { Rim } from "../src/world/engine/crowd/rim.ts";
import { Spots } from "../src/world/engine/crowd/spots.ts";
import { Day } from "../src/world/engine/day/day.ts";
import { Timeline } from "../src/world/engine/kit/timeline.ts";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { savePassCharacter } = await import("../src/server/personaje.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { hideFromScreen } = await import("../src/server/stands.ts");
const { liveStateFor, dayFor } = await import("../src/server/vivo/compartida.ts");
const repo = getRepo();
const code = "26440c0302";
const visible = "26440c0300";

async function pass(d, chosen, minute) {
  const { pass } = await paseDePrueba(repo, d);
  if (chosen) assert.ok(await savePassCharacter(pass.id, await getOrCreateAccessKey(pass.id), chosen));
  if (minute) await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: `2026-03-01T10:0${minute}:00.000Z` });
  return pass.id;
}

test("la pared solo suma códigos visibles en orden de entrada, sin acabado ni datos del pase; el día no los guarda", async () => {
  const d = await eventoDePrueba(repo);
  const { event } = d;
  await pass(d, code);
  await pass(d, null, 2);
  assert.ok(!("characters" in await liveStateFor("panel", event)));
  await pass(d, "2000000001", 5);
  await pass(d, code, 1);
  await hideFromScreen(event, await pass(d, code, 3));
  await repo.revokePass(event.id, await pass(d, code, 4));
  const live = await liveStateFor("screen", event);
  assert.deepEqual(live.characters, [visible, null, null, null, "2000000000"]);
  assert.deepEqual([live.issued, live.entered, live.world.entered], [6, 5, 5]);
  const sample = await liveStateFor("sample", event);
  assert.deepEqual(sample.characters, live.characters);
  const { crowd } = island({ ...sample.world, characters: sample.characters }, false);
  chosen(crowd.only("inside")[0], visible);
  chosen(crowd.only("inside").at(-1), "2000000000");
  assert.ok(!("characters" in await liveStateFor("panel", { ...event, published: false })));
  assert.doesNotMatch(JSON.stringify(await dayFor("panel", event)), /characters|26440c/);
});

test("solo viajan las últimas 300 entradas; a igual hora el orden es estable y el total no cambia", async () => {
  const d = await eventoDePrueba(repo, { beneficio: false });
  await pass(d, "2000000001", 1);
  for (let i = 0; i < 298; i++) await pass(d, null, 2);
  const a = await pass(d, code, 3);
  const b = await pass(d, "20530a0002", 3);
  const live = await liveStateFor("panel", d.event);
  assert.equal(live.entered, 301);
  assert.deepEqual(live.characters, [...Array(298).fill(null), ...(a < b ? [visible, "20530a0000"] : ["20530a0000", visible])]);
});

function island(state, still) {
  const crowd = new Crowd(), timeline = new Timeline(), spots = new Spots();
  spots.survey(({ x, z }) => Math.hypot(x, z) < 9);
  const noop = () => {};
  const stage = { crowd, timeline, spots, still, rim: new Rim(crowd, timeline), accent: "#123456", has: () => false,
    clearLanterns: noop, raiseLanterns: noop, openVote: noop, welcome: noop };
  const day = new Day(stage, state, { onShown: noop, onNews: noop });
  return { crowd, day };
}

const initial = { registered: 3, entered: 1, characters: [visible], handed: { shirts: 1 }, stamps: 0, vote: null, raffle: null, sponsor: null, ended: false };
function chosen(person, code) {
  assert.deepEqual(person.look, { ...person.look, ...lookOf("", code), backpack: null });
}

test("al abrir y al cruzar el puente se ve el personaje; la polera no lo tapa y al ocultarlo desaparece", () => {
  const { crowd, day } = island(initial, false);
  chosen(crowd.only("inside")[0], visible);
  const next = { ...initial, entered: 3, characters: [null, "20530a0000", visible] };
  day.receive(next);
  day.step(0, 3);
  assert.equal(crowd.only("inside")[0].look.top, "#123456");
  assert.equal(crowd.only("arriving").length, 2);
  for (const code of next.characters.slice(1)) chosen(crowd.only("arriving").find(p => p.look.top === lookOf("", code).top), code);
  day.receive({ ...next, characters: undefined });
  assert.ok(crowd.people.every(p => p.look.top !== lookOf("", visible).top));
});

test("sin movimiento, incluso llena, la isla muestra las últimas entradas sin sumar muñecos", () => {
  const state = { ...initial, registered: 500, entered: 300, characters: undefined };
  const { crowd, day } = island(state, true);
  day.receive({ ...state, entered: 301, characters: [...Array(299).fill(null), visible] });
  assert.equal(crowd.only("inside").length, 270);
  chosen(crowd.only("inside").at(-1), visible);
});

test("la isla plana conserva la ropa y la piel elegidas sin cambiar la figura común", async () => {
  const { componente, nodes } = await import("./lib/componente.mjs");
  const { render } = componente("world/flat/Crowd.tsx");
  const paint = code => nodes(render("Person", { c: k => k, painted: true, figure: {index:0,x:0,y:0}, code }))
    .map(n => n.props.stroke ?? n.props.fill).filter(Boolean);
  assert.deepEqual(paint(null), ["accent", "wood"]);
  assert.deepEqual(paint(visible), [lookOf("", visible).top, lookOf("", visible).skin]);
});
