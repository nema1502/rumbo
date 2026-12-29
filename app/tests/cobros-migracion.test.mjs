// La app ya está desplegada y Postgres tiene todo menos la 034, que llega después que otras con número más alto: los stands no
// cobran, y el panel, el informe, la lista de stands y el borrado de datos andan como antes. Al migrar, la misma app se entera sin reiniciar.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { redDeCobros } from "./lib/red-de-cobros.mjs";

process.env.RUMBO_TEST_ENGINE = "pglite";
const { APP_DIR, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } = await import("./lib/entorno.mjs");
const antes = join(entornoDePrueba(), "sin-la-034");
mkdirSync(antes);
const [migraciones, LA_034] = [join(APP_DIR, "src", "server", "migrations-pg"), "034-el-stand-cobra.sql"];
for (const archivo of readdirSync(migraciones).filter((f) => f.endsWith(".sql") && f !== LA_034)) copyFileSync(join(migraciones, archivo), join(antes, archivo));
process.env.RUMBO_PG_MIGRATIONS_DIR = antes;
const { getDb, closeDb } = await import("../src/server/base/index.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { eventSales, salesTotal } = await import("../src/server/cobros/ventas.ts");
const { createStand, deleteStand, getAdminStands } = await import("../src/server/stands.ts");
const { borrarPase } = await import("../src/server/retencion/borrar.ts");
const caja = await import("../src/app/api/stand/[codigo]/caja/route.ts");
const planilla = await import("../src/app/api/stand/[codigo]/caja/csv/route.ts");
const cuenta = await import("../src/app/api/pagar/[codigo]/route.ts");

test("sin la 034 no se rompe nada, y al aplicarla los stands cobran sin reiniciar", async (t) => {
  t.after(closeDb);
  redDeCobros(chargeNetwork);
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const event = await repo.updateEvent(datos.event.id, { published: true });
  const luna = await createStand(event, { name: "Luna Estudio" }, repo);
  const codigo = (await ensureStationCodes(event, repo)).find((c) => c.standId === luna.id).code;
  const con = (valor) => ({ params: Promise.resolve({ codigo: valor }) });
  const ver = async () => (await caja.GET(await pedido("http://x/api", { method: "GET" }), con(codigo))).status;
  const sumar = async () => (await caja.POST(await pedido("http://x/api", { body: { action: "product", name: "Print", cents: 1000 } }), con(codigo))).status;
  const mirar = async () => (await cuenta.GET(await pedido("http://x/api", { method: "GET" }), con("ABCDEFGH23"))).status;

  assert.deepEqual([await eventSales(event), await salesTotal(event.id)], [null, null], "el panel y el informe salen como antes");
  assert.deepEqual([await ver(), await sumar(), await mirar()], [409, 409, 404]);
  assert.equal((await planilla.GET(await pedido("http://x/api", { method: "GET" }), con(codigo))).status, 409);
  await deleteStand((await createStand(event, { name: "Otro" }, repo)).id);
  assert.deepEqual((await getAdminStands(event, repo)).stands.map((s) => s.name), ["Luna Estudio"], "un stand se saca como siempre");

  for (const etapa of ["datos", "solicitud"]) {
    const { pass } = await paseDePrueba(repo, datos);
    await getDb().transaction((tx) => borrarPase(tx, pass.id, etapa, new Date().toISOString()));
    assert.equal((await repo.getPassView(pass.id)).person.name, "", `el borrado de datos (${etapa}) no pide las tablas de los cobros`);
  }

  assert.deepEqual((await migratePostgres(getDb(), migraciones)).applied, [LA_034]);
  assert.deepEqual([await sumar(), await ver(), await mirar()], [200, 200, 404]);
  assert.deepEqual(await eventSales(event), { count: 0, cents: 0, stands: [] });
});
