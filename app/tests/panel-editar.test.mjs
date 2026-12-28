// El panel edita un evento publicado sin tocar el contrato ni salir a la red.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, MOTOR } from "./lib/entorno.mjs";

entornoDePrueba();
const { NextRequest } = await import("next/server");
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateOrganizerKey, getPanelState } = await import("../src/server/panel.ts");
const { createEventFromTemplate, TemplateInputError } = await import("../src/server/kit/plantillas.ts");
const { PATCH } = await import("../src/app/api/admin/[slug]/route.ts");
const repo = getRepo();

// SQLite conserva el texto con desfase. En ambos motores Postgres, timestamptz vuelve en UTC.
function storedTime(iso) {
  return MOTOR === "sqlite" ? iso : new Date(iso).toISOString();
}

async function setup(name, endsAt = null, saved = {}) {
  const draft = await createEventFromTemplate(repo, { name, template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", place: "Sucre", organizerName: "GDG" });
  const event = await repo.updateEvent(draft.id, { published: true, endsAt, ...saved });
  const key = await getOrCreateOrganizerKey(event.id);
  const { edit } = await getPanelState(event);
  async function save(changes, k = key) {
    const request = new NextRequest(`http://localhost/api/admin/${event.slug}?k=${k}`, { method: "PATCH", body: JSON.stringify({ ...edit, ...changes }) });
    const res = await PATCH(request, { params: Promise.resolve({ slug: event.slug }) });
    return { status: res.status, body: await res.json() };
  }
  return { event, save, edit };
}

test("la casilla guarda solo la opción del evento y protege contra ediciones viejas", async (t) => {
  const { event, save, edit } = await setup("Acceso por lista");
  const state = async () => getPanelState(await repo.getEventById(event.id));
  t.after(() => { delete process.env.RUMBO_LIST_ONLY_EVENTS; });
  process.env.RUMBO_LIST_ONLY_EVENTS = event.slug;
  assert.equal((await state()).listOnly, true);
  assert.equal((await state()).edit.listOnly, false);
  assert.equal((await state()).listOnlyByEnv, true);
  assert.equal((await save({ listOnly: "false" })).status, 422);
  assert.equal((await save({ listOnly: true }, "")).status, 401);
  assert.equal((await save({ listOnly: true })).status, 200);
  const closed = await state();
  assert.equal(closed.edit.listOnly, true);
  assert.notEqual(closed.edit.version, edit.version);
  assert.deepEqual(await save({ listOnly: false }), { status: 409, body: { error: "changed" } });
  assert.equal((await save({ ...closed.edit, listOnly: false })).status, 200);
  assert.equal((await state()).edit.listOnly, false);
  assert.equal((await state()).listOnly, true);
  process.env.RUMBO_LIST_ONLY_EVENTS = "";
  assert.equal((await state()).listOnly, false);
  assert.equal((await state()).listOnlyByEnv, false);
});

test("pide acceso al panel y rechaza todo el cambio si falla un dato", async () => {
  const { event, save } = await setup("Acceso panel");
  for (const key of ["", "incorrecta"]) assert.equal((await save({ name: "Otro" }, key)).status, 401);
  for (const bad of [
    { name: " ab " }, { place: " " }, { place: "x".repeat(81) }, { venue: "x".repeat(81) }, { description: null },
    { startsAtLocal: "2027-02-30T12:00" }, { endsAtLocal: "2027-02-01T09:00" }, { endsAtLocal: "2027-02-08T09:01" },
  ]) assert.equal((await save({ name: "Otro", ...bad })).status, 422);
  assert.deepEqual(await repo.getEventById(event.id), event);
});

test("la descripción admite 2000 caracteres y rechaza el cambio completo con uno más", async () => {
  const { event, save } = await setup("Descripción panel");
  const description = "x".repeat(2000);
  assert.deepEqual(await save({ name: "Otro", description: description + "x" }), { status: 400, body: { error: "description" } });
  assert.deepEqual(await repo.getEventById(event.id), event);
  assert.equal((await save({ description })).status, 200);
  assert.deepEqual(await repo.getEventById(event.id), { ...event, description });
});

test("una descripción y un lugar guardados antes del tope no traban la edición: quedan enteros o se acortan, y no crecen", async () => {
  const description = "d".repeat(2500);
  const venue = "v".repeat(100);
  const { event, save } = await setup("Textos de antes", null, { description, venue });
  assert.deepEqual(await save({ description: description + "d" }), { status: 400, body: { error: "description" } });
  assert.deepEqual(await save({ venue: venue + "v" }), { status: 422, body: { error: "venue" } });
  assert.deepEqual(await repo.getEventById(event.id), event);
  assert.equal((await save({ name: "Con otro nombre", venue: venue.slice(1) })).status, 200);
  assert.deepEqual(await repo.getEventById(event.id), { ...event, name: "Con otro nombre", venue: venue.slice(1) });
});

test("la plantilla admite un lugar de 80 caracteres y no crea el evento con uno más", async () => {
  const input = { name: "Lugar plantilla", template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", place: "Sucre", organizerName: "GDG" };
  const venue = "x".repeat(80);
  const before = await repo.listEvents();
  await assert.rejects(createEventFromTemplate(repo, { ...input, venue: venue + "x" }),
    (error) => error instanceof TemplateInputError && error.field === "venue");
  assert.deepEqual(await repo.listEvents(), before);
  const draft = await createEventFromTemplate(repo, { ...input, venue: ` ${venue} ` });
  assert.equal((await repo.getEventById(draft.id)).venue, venue);
});

test("avisa antes de mover el vencimiento y solo acepta el que se mostró", async () => {
  const { event, edit, save } = await setup("Horario panel");
  assert.equal(edit.startsAtLocal, "2027-02-01T09:00");
  const types = await repo.listTicketTypes(event.id);
  const changes = { name: " Otro ", description: "Nueva", startsAtLocal: "2027-02-02T10:00", endsAtLocal: "2027-02-02T17:00", place: " La Paz ", venue: " Aula 1 ", capacity: 1, published: false, contractId: "C123" };
  const warning = await save(changes);
  assert.equal(warning.status, 409);
  assert.equal(warning.body.expiresAt, Date.parse("2027-02-03T17:00:00-04:00"));
  const confirmExpiry = warning.body.expiresAt;
  assert.equal((await save({ ...changes, confirmExpiry, endsAtLocal: "2027-02-02T18:00" })).status, 409);
  assert.deepEqual(await repo.getEventById(event.id), event);
  assert.equal((await save({ ...changes, confirmExpiry })).status, 200);
  assert.equal((await save({ name: "Pestaña vieja" })).status, 409);
  const updated = await repo.getEventById(event.id);
  assert.deepEqual(updated, {
    ...event, name: "Otro", description: "Nueva", place: "La Paz", venue: "Aula 1",
    startsAt: storedTime("2027-02-02T10:00:00-04:00"), endsAt: storedTime("2027-02-02T17:00:00-04:00"),
  });
  const { edit: reopened } = await getPanelState(updated);
  assert.equal(reopened.startsAtLocal, changes.startsAtLocal);
  assert.equal(reopened.endsAtLocal, changes.endsAtLocal);
  assert.deepEqual(await repo.listTicketTypes(event.id), types);
});

test("mover solo el inicio conserva el final exacto y no pide confirmar si el vencimiento es el mismo", async () => {
  const { event, save } = await setup("Cambio de inicio", "2027-02-01T17:00:30-04:00");
  assert.equal((await save({ startsAtLocal: "2027-02-01T10:00" })).status, 200);
  assert.deepEqual(await repo.getEventById(event.id), { ...event, startsAt: storedTime("2027-02-01T10:00:00-04:00") });
});

test("sin cambio de vencimiento guarda sin aviso", async () => {
  const { event, save } = await setup("Nombre panel");
  assert.equal((await save({ name: "Corregido" })).status, 200);
  assert.deepEqual(await repo.getEventById(event.id), { ...event, name: "Corregido" });
});
