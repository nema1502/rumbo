// La app ya está desplegada y a Postgres todavía le falta la migración 042, la de la huella con cada ganador: se anota quién ganó, la
// lista ya no se cambia y el informe sale. Al migrar, cada ganador recibe la huella de su lista, si todavía está.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Un PGlite propio, y no la base ya migrada de la corrida.
process.env.RUMBO_TEST_ENGINE = "pglite";
const { APP_DIR, entornoDePrueba, eventoDePrueba, paseDePrueba } = await import("./lib/entorno.mjs");
const migraciones = join(APP_DIR, "src", "server", "migrations-pg");
const sinLaHuella = join(entornoDePrueba(), "sin-la-042");
mkdirSync(sinLaHuella);
for (const file of readdirSync(migraciones).filter((f) => f < "042")) copyFileSync(join(migraciones, file), join(sinLaHuella, file));
process.env.RUMBO_PG_MIGRATIONS_DIR = sinLaHuella;

const { closeDb, getDb } = await import("../src/server/base/index.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { recordRaffleWinner } = await import("../src/server/sorteo.ts");
const { freezeRaffleList, thawRaffleList } = await import("../src/server/vivo.ts");

const repo = getRepo();
const proofUrl = "https://sorteo.example/comprobante";

/** Un evento con su lista cerrada y un ganador anotado. */
async function sorteado() {
  const d = await eventoDePrueba(repo);
  await repo.createBenefit({ eventId: d.event.id, name: "Auriculares", kind: "prize", station: "Mesa de premios", templateKey: "prize", stock: 1 });
  const { pass } = await paseDePrueba(repo, d);
  await repo.updatePass(pass.id, { status: "checked_in" });
  const lista = await freezeRaffleList(d.event);
  assert.equal((await recordRaffleWinner(repo, d.event, { code: pass.id, proofUrl }, async () => 64)).ok, true);
  return { event: d.event, lista };
}
const sorteoDelInforme = async ({ event }) => (await buildEventReportData(event, repo)).raffle;

test("sin la 042 se anota al ganador y sale el informe; al migrar, cada uno recibe la huella de su lista, si no se borró", async () => {
  const [normal, reemplazada, borrada] = [await sorteado(), await sorteado(), await sorteado()];
  await assert.rejects(thawRaffleList(normal.event), /winner_recorded/);
  // Lo que se podía hacer antes: cerrar otra lista, o borrarla, con el ganador ya anotado.
  await getDb().run(
    "INSERT INTO raffle_lists (id, event_id, frozen_at, scope, total, participants, sha256) VALUES ('otra', ?, ?, 'all', 0, '[]', 'otra')",
    [reemplazada.event.id, new Date(Date.now() + 1000).toISOString()],
  );
  await getDb().run("DELETE FROM raffle_lists WHERE event_id = ?", [borrada.event.id]);
  for (const evento of [normal, reemplazada, borrada]) assert.deepEqual(await sorteoDelInforme(evento), { proofUrl });

  await migratePostgres(getDb(), migraciones);
  for (const evento of [normal, reemplazada]) assert.deepEqual(await sorteoDelInforme(evento), { proofUrl, sha256: evento.lista.sha256 });
  assert.deepEqual(await sorteoDelInforme(borrada), { proofUrl });
  const nuevo = await sorteado();
  assert.deepEqual(await sorteoDelInforme(nuevo), { proofUrl, sha256: nuevo.lista.sha256 });
  await closeDb();
});
