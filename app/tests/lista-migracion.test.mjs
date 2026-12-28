import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Un PGlite propio, y no la base ya migrada de la corrida.
process.env.RUMBO_TEST_ENGINE = "pglite";
const { APP_DIR, entornoDePrueba } = await import("./lib/entorno.mjs");

const migraciones = join(APP_DIR, "src", "server", "migrations-pg");
const sinLista = join(entornoDePrueba(), "sin-la-043");
mkdirSync(sinLista);
const [antes, despues] = [readdirSync(migraciones).filter((f) => f < "043"), readdirSync(migraciones).filter((f) => f >= "043")];
for (const file of antes) copyFileSync(join(migraciones, file), join(sinLista, file));
process.env.RUMBO_PG_MIGRATIONS_DIR = sinLista;

const { closeDb, getDb } = await import("../src/server/base/index.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { getRepo } = await import("../src/server/repo.ts");

const { editEvent, eventEditForm } = await import("../src/server/editar-evento.ts");

test("sin la 043 se puede editar sin activar la lista; al migrar se activa sin reiniciar", async (t) => {
  t.after(() => closeDb());
  const repo = getRepo();
  const event = await repo.createEvent({
    slug: "sin-lista", name: "Encuentro", startsAt: "2027-01-16T09:00:00-04:00",
    place: "La Paz", organizerName: "La comunidad", listOnly: false,
  });
  assert.equal(event.listOnly, false);
  const form = { ...eventEditForm(event), description: "Cambio" };
  assert.deepEqual(await editEvent(repo, event, form), { ok: true });
  const edited = await repo.getEventById(event.id);
  assert.deepEqual(edited, { ...event, description: "Cambio" });
  const restricted = { ...eventEditForm(edited), listOnly: true, description: "Privado" };
  assert.deepEqual(await editEvent(repo, edited, restricted), { error: "unavailable" });
  assert.deepEqual(await repo.getEventById(event.id), edited);

  assert.deepEqual((await migratePostgres(getDb(), migraciones)).applied, despues);
  assert.deepEqual(await editEvent(repo, edited, restricted), { ok: true });
  assert.deepEqual(await repo.getEventById(event.id), { ...edited, listOnly: true, description: "Privado" });
});
