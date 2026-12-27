// La isla de cada evento, leída de la base: cómo se ve, qué lugares tiene y qué se eligió. La de un evento que nadie armó
// como isla (los de antes, los hechos a mano) sale de lo que entrega. Y para una lista, siempre las mismas consultas.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_PRESENCE = "1";
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { TEMPLATE_IDS, createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { chooseGate } = await import("../src/server/presencia/tablas.ts");
const { createStand, setRouteGoal } = await import("../src/server/stands.ts");
const { eventWorld, eventWorlds } = await import("../src/server/world/event-world.ts");
const { createBoothsOnce, readWorld, saveWorld } = await import("../src/server/world/tables.ts");
const { TEMPLATE_WORLDS, defaultLook } = await import("../src/world/templates.ts");

const repo = getRepo();
const plantilla = (template, extra = {}) => createEventFromTemplate(repo, { template, lang: "es", startsAtLocal: "2027-01-16T09:00", place: "La Paz", organizerName: "La comunidad", ...extra });
const ISLA = { theme: "orbit", accent: "violet", emblem: "heart", logoUrl: null };

test("un evento de una plantilla que nadie vistió se ve como ella, con los lugares de lo que entrega", async () => {
  for (const id of TEMPLATE_IDS) {
    const { look, places, options } = await eventWorld(await plantilla(id));
    assert.deepEqual(look, { ...TEMPLATE_WORLDS[id].look, logoUrl: null }, id);
    // Los stands, la votación y el auspicio se eligen en la isla: sin ella, no están.
    assert.deepEqual(["booths", "vote", "fountain"].filter((lugar) => places.includes(lugar)), [], id);
    assert.deepEqual(["food", "coffee", "stage", "raffle"].filter((lugar) => !places.includes(lugar)), [], id);
    assert.equal(places.includes("teams"), id === "hackaton");
    assert.ok(options.food.meals.length > 0, id);
  }
});

test("un evento armado a mano tiene la isla con playa y los lugares de lo que da", async () => {
  const { event, ticket } = await eventoDePrueba(repo);
  assert.deepEqual(await eventWorld(event).then(({ look, places }) => [look, places]), [defaultLook(null), ["food"]]);

  const polera = await repo.createBenefit({ eventId: event.id, name: "Polera", kind: "merch", stock: 25 });
  await repo.linkBenefit(ticket.id, polera.id, 1);
  // Lo que no es comida, polera ni premio no tiene un lugar en la isla.
  const taza = await repo.createBenefit({ eventId: event.id, name: "Seguir la cuenta", kind: "other" });
  await repo.linkBenefit(ticket.id, taza.id, 2);
  await repo.createTicketType({ eventId: event.id, name: "Jurado", credentialKind: "judge" });
  const { places, options } = await eventWorld(event);
  assert.deepEqual(places, ["food", "shirts", "stage"]);
  assert.deepEqual([options.shirts, options.stage, options.food], [{ for: "everyone", count: 25 }, { roles: ["judge"] }, { meals: ["lunch"], dinner: "no" }]);

  // El premio de la ruta de stands no es un sorteo; el otro, sí.
  await createStand(event, { name: "Acme" });
  await setRouteGoal(event, { target: 1 });
  assert.deepEqual((await eventWorld(event)).places, ["food", "shirts", "booths", "stage"]);
  await repo.createBenefit({ eventId: event.id, name: "Premio", kind: "prize" });
  assert.ok((await eventWorld(event)).places.includes("raffle"));
});

test("lo que se eligió en la isla se ve apenas se guarda, y los stands son los que hay desde que se crean", async () => {
  const event = await plantilla("meetup");
  await saveWorld(event.id, { look: ISLA, booths: 4, topic: "topic", perPerson: 0.25 }, "keep");
  await chooseGate(event.id);
  const { look, places, options } = await eventWorld(event);
  assert.deepEqual(look, ISLA);
  assert.deepEqual(["booths", "vote", "fountain"].filter((lugar) => !places.includes(lugar)), []);
  assert.deepEqual([options.booths, options.vote, options.fountain], [{ count: 4 }, { topic: "topic" }, { perPerson: 0.25 }]);

  assert.equal(await createBoothsOnce(event.id, async () => undefined), true);
  assert.ok(!(await eventWorld(event)).places.includes("booths"), "ya se crearon y no queda ninguno: alguien los sacó");
  await createStand(event, { name: "Acme" });
  assert.deepEqual((await eventWorld(event)).options.booths, { count: 1 });
});

test("una votación abierta pone el faro, aunque nadie la haya elegido en la isla", async () => {
  const event = await plantilla("taller");
  await getDb().run("INSERT INTO ballots (id, event_id, contract_id, question, options_json, min_enrolled, created_at) VALUES (?, ?, ?, 'Una pregunta', '[]', 10, ?)", [randomUUID(), event.id, randomUUID(), new Date().toISOString()]);
  assert.ok((await eventWorld(event)).places.includes("vote"));
});

test("un color o un mundo que este código no conoce no rompe nada: vale el de la plantilla", async () => {
  const event = await plantilla("iwd");
  await saveWorld(event.id, { look: ISLA, booths: null, topic: null, perPerson: null }, "keep");
  await getDb().run("UPDATE event_worlds SET theme = 'volcano', accent = 'silver', vote_topic = 'snack' WHERE event_id = ?", [event.id]);
  const { look, topic } = await readWorld(event);
  assert.deepEqual([look, topic], [{ theme: "island", accent: "violet", emblem: "heart", logoUrl: null }, null]);
});

test("la lista de eventos trae todas sus islas con las mismas consultas, sean uno o veinte", async () => {
  assert.equal((await eventWorlds([])).size, 0);
  const eventos = [];
  for (let i = 0; i < 20; i++) eventos.push(i % 2 ? await plantilla(TEMPLATE_IDS[i % 6]) : (await eventoDePrueba(repo)).event);
  await saveWorld(eventos[3].id, { look: ISLA, booths: 2, topic: null, perPerson: null }, "keep");

  const db = getDb();
  const contar = async (lista) => {
    const { all, one } = db;
    let consultas = 0;
    db.all = (...args) => (consultas++, all.apply(db, args));
    db.one = (...args) => (consultas++, one.apply(db, args));
    try {
      return { islas: await eventWorlds(lista), consultas };
    } finally {
      delete db.all;
      delete db.one;
    }
  };
  const una = await contar(eventos.slice(0, 1));
  const todas = await contar(eventos);
  assert.equal(todas.consultas, una.consultas);
  assert.equal(todas.islas.size, 20);
  for (const event of eventos) assert.deepEqual(todas.islas.get(event.id), await eventWorld(event), event.name);
  assert.deepEqual(todas.islas.get(eventos[3].id).look, ISLA);
});
