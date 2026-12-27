// La app ya está desplegada y a Postgres todavía le falta la migración 033, la de la isla: todo se ve y se arma con lo que
// propone cada plantilla, crear un evento no falla, y al migrar no hay que reiniciar nada.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Un PGlite propio, y no la base ya migrada de la corrida.
process.env.RUMBO_TEST_ENGINE = "pglite";
const { APP_DIR, capturarConsola, entornoDePrueba } = await import("./lib/entorno.mjs");
const { navegador } = await import("./lib/navegador-falso.mjs");
const migraciones = join(APP_DIR, "src", "server", "migrations-pg");
const sinLaIsla = join(entornoDePrueba(), "sin-la-033");
mkdirSync(sinLaIsla);
const [antes, despues] = [readdirSync(migraciones).filter((f) => f < "033"), readdirSync(migraciones).filter((f) => f >= "033")];
for (const file of antes) copyFileSync(join(migraciones, file), join(sinLaIsla, file));
process.env.RUMBO_PG_MIGRATIONS_DIR = sinLaIsla;

const { closeDb, getDb } = await import("../src/server/base/index.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { eventWorld, eventWorlds } = await import("../src/server/world/event-world.ts");
const { openBooths, panelProposal } = await import("../src/server/world/after-publish.ts");
const { openIsland } = await import("../src/server/world/drafts.ts");
const { findLogo } = await import("../src/server/world/tables.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { proposePlan } = await import("../src/world/plan.ts");
const { publicarMundo } = await import("../src/app/admin/nuevo/actions.ts");
const { guardarMundo } = await import("../src/app/admin/[slug]/armar/actions.ts");

test("sin la 033 cada evento se ve como su plantilla y se crea igual; con ella, la misma instancia guarda la isla", async () => {
  const repo = getRepo();
  const quien = navegador();
  const look = { theme: "orbit", accent: "pink", emblem: "heart", logoUrl: null };
  const plan = { ...proposePlan("devfest", { t: makeT("es"), city: "La Paz", organizer: "La comunidad", today: new Date("2026-12-27T22:00:00Z") }), look };

  const { resultado: salida, lineas } = await capturarConsola(() => quien.pide(publicarMundo, plan, "publish"));
  assert.match(salida.va, /\/publicando$/);
  assert.ok(lineas.some((linea) => linea.includes("033")), "queda dicho en el registro del servidor");
  const event = await repo.getEventBySlug(salida.va.split("/")[2]);
  const deLaPlantilla = { theme: "island", accent: "green", emblem: "megaphone", logoUrl: null };
  assert.deepEqual((await eventWorld(event)).look, deLaPlantilla);
  assert.equal((await eventWorlds([event])).size, 1);
  assert.deepEqual(await panelProposal(event), { topic: null, sponsor: null });
  assert.equal(await findLogo(`${"a".repeat(32)}.png`), null);
  await openBooths(event, "es");

  assert.deepEqual((await migratePostgres(getDb(), migraciones)).applied, despues);
  const { plan: guardado, version } = await openIsland(repo, event, "es");
  assert.deepEqual(guardado.look, deLaPlantilla);
  const { ok, island } = await quien.pide(guardarMundo, event.id, version, { ...guardado, look }, false);
  assert.deepEqual([ok, island.plan.look, (await eventWorld(event)).look], [true, look, look]);
  await closeDb();
});
