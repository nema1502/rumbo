import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo, SqlRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { getMetrics } = await import("../src/server/metricas.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { chooseGate } = await import("../src/server/presencia/tablas.ts");
const { createEvent, findEvent } = await import("../scripts/lib/day-event.mjs");
const repo = getRepo();
const organizer = { publicKey: () => "organizador-de-muestra" };
const input = { name: "Taller", organizerName: "Grupo", place: "Sucre", startsAt: "2027-02-01T09:00:00-04:00" };
// A ambos lados de la medianoche de Bolivia, sin cambiar el reloj del motor.
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const first = day(-1), last = day(1);
const totals = async () => (await getMetrics(first, last)).totals;

test("la creación común cuenta, aun con dirección de muestra; ni formulario ni edición cambian la marca", async () => {
  const before = await totals();
  const real = await repo.createEvent({ ...input, slug: "whole-day" });
  await repo.updateEvent(real.id, { countsInMetrics: false, name: "Otro taller" });
  await createEventFromTemplate(repo, { ...input, template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", countsInMetrics: false });
  await assert.rejects(findEvent(repo, real.slug, organizer), { message: "/e/whole-day is another event. Choose a different name with --slug" });
  assert.equal((await repo.getEventById(real.id)).name, "Otro taller");
  assert.deepEqual(await totals(), { ...before, events: before.events + 2, published: before.published + 1 });
});

test("el día entero nace fuera de las métricas incluso con otra dirección y al retomarlo", async () => {
  const before = await totals();
  const event = await createEvent(repo, { slug: "otro-dia", lang: "en", people: 10, organizer });
  assert.deepEqual(await totals(), before);
  assert.equal((await findEvent(repo, event.slug, organizer)).id, event.id);
  assert.deepEqual(await totals(), before);
});

test("la creación directa de muestras no cuenta ni al publicar y editar", async () => {
  const before = await totals();
  const event = await repo.createEvent({ ...input, slug: "ensayo", countsInMetrics: false, published: false });
  assert.deepEqual(await totals(), before);
  await repo.updateEvent(event.id, { countsInMetrics: true, published: true });
  assert.deepEqual(await totals(), before);
});

test("retomar muestras anteriores exige prueba, no solo la dirección", async () => {
  const before = await totals();
  const guided = await repo.createEvent({ ...input, slug: "pasa-por-la-puerta", name: "Sample hackathon", organizerName: "The community", capacity: 500,
    description: "A sample event, to try both sides of Rumbo: the people who arrive and the people at the door." });
  const replay = await repo.createEvent({ ...input, slug: "workshop-replay", organizerAccount: organizer.publicKey() });
  assert.equal(await repo.resumeSample(guided.id, { guided: true }), false);
  assert.equal(await repo.resumeSample(replay.id, { organizerAccount: "otro" }), false);
  assert.deepEqual(await totals(), { ...before, events: before.events + 2, published: before.published + 2 });
  await chooseGate(guided.id, { autoAuthorize: true });
  assert.equal(await repo.resumeSample(guided.id, { guided: true }), true);
  assert.equal(await repo.resumeSample(replay.id, { organizerAccount: organizer.publicKey() }), true);
  assert.deepEqual(await totals(), before);
});

test("la puerta automática no convierte un evento publicado en la muestra guiada", async () => {
  const real = await repo.createEvent({ ...input, slug: "puerta-publica", capacity: 500, published: true });
  await chooseGate(real.id, { autoAuthorize: true });
  const before = await totals();
  assert.equal(await repo.resumeSample(real.id, { guided: true }), false);
  assert.deepEqual(await totals(), before);
});

const seed = { ...input, slug: "hackaton-comunidad", name: "Community hackathon", organizerName: "The community",
  description: "A whole day to build as a team. Register for free, or add lunch." };

// La misma dirección en cada instalación, sin dejar la muestra para el caso siguiente.
test("la muestra anterior sin contrato compartido se reconoce por sus dos entradas", async () => {
  const rollback = new Error("fin de la prueba");
  await assert.rejects(getDb().transaction(async (tx) => {
    const isolated = new SqlRepo(tx);
    const event = await isolated.createEvent({ ...seed, name: "Hackatón de la comunidad", organizerName: "La comunidad",
      description: "Un día entero para construir en equipo. Inscribite gratis, o sumá el almuerzo.", contractId: null });
    await isolated.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, sortOrder: 0 });
    assert.equal(await isolated.resumeSample(event.id, { seedContract: null }), false);
    await isolated.createTicketType({ eventId: event.id, name: "Con almuerzo", priceUsdc: 10, sortOrder: 1 });
    assert.equal(await isolated.resumeSample(event.id, { seedContract: null }), true);
    throw rollback;
  }), (error) => error === rollback);
});

test("refresh reconoce la muestra en inglés antes de cambiar el contrato, no otro evento con la misma dirección", async () => {
  const before = await totals();
  const event = await repo.createEvent({ ...seed, contractId: "OLD", description: "Otro evento" });
  const free = await repo.createTicketType({ eventId: event.id, name: "Registration", priceUsdc: 0, sortOrder: 0, contractId: "OLD" });
  await repo.createTicketType({ eventId: event.id, name: "Full day", priceUsdc: 10, sortOrder: 1, contractId: "PAID" });
  assert.equal(await repo.resumeSample(event.id, { seedContract: "NEW" }), false);
  assert.deepEqual(await repo.getEventById(event.id), event);
  assert.deepEqual(await totals(), { ...before, events: before.events + 1, published: before.published + 1 });
  await repo.updateEvent(event.id, { description: seed.description });
  assert.equal(await repo.resumeSample(event.id, { seedContract: "NEW" }), true);
  assert.deepEqual(await totals(), before);
  await repo.updateEvent(event.id, { contractId: "NEW" });
  await repo.updateTicketType(free.id, { contractId: "NEW" });
  assert.equal((await repo.getEventById(event.id)).contractId, "NEW");
  assert.equal((await repo.getTicketType(free.id)).contractId, "NEW");
  assert.deepEqual(await totals(), before);
});
