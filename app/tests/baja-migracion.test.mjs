// La app ya está desplegada, pero Postgres todavía está en 025. Misma instancia antes y después.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Por defecto PGlite propio, no la base ya migrada del runner. Para repetir con Postgres real,
// RUMBO_TEST_BAJA_URL tiene que ser la URL de una base local vacía, exclusiva para esta prueba.
const url = process.env.RUMBO_TEST_BAJA_URL;
if (url) {
  assert.equal(new URL(url).hostname, "127.0.0.1");
  process.env.DATABASE_URL = url;
}
process.env.RUMBO_TEST_ENGINE = url ? "postgres" : "pglite";
const { APP_DIR, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } = await import("./lib/entorno.mjs");
const dir = join(entornoDePrueba(), "hasta-025");
mkdirSync(dir);
const migrations = join(APP_DIR, "src", "server", "migrations-pg");
for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql") && f < "026")) copyFileSync(join(migrations, file), join(dir, file));
process.env.RUMBO_PG_MIGRATIONS_DIR = dir;
const { getDb, closeDb } = await import("../src/server/base/index.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateOrganizerKey, getPanelState } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const { buildSnapshot, processScanItems, noteScanItem } = await import("../src/server/escaner.ts");
const { markScannerSeen, reopenScanner, revokeScanner, scannerSessionsByEvent } = await import("../src/server/sesion-escaner.ts");
const { createStand, answerConsent, getStandPanel, saveContactNote } = await import("../src/server/stands.ts");
const { POST } = await import("../src/app/api/admin/[slug]/baja/route.ts");

test("025 mantiene el escáner y el panel sin bajas; 026 habilita la baja sin reiniciar", async (t) => {
  const db = getDb();
  t.after(closeDb);
  if (url) {
    assert.equal((await db.one("SELECT COUNT(*) AS n FROM pg_tables WHERE schemaname = 'public'")).n, 0);
    await migratePostgres(db, dir);
  }
  const repo = getRepo();
  const data = await eventoDePrueba(repo, { slug: "baja-migracion" });
  const { event, lunch } = data;
  const { pass } = await paseDePrueba(repo, data);
  const stand = await createStand(event, { name: "Nube" }, repo);
  const booth = { kind: "stand", id: stand.id };
  const table = { kind: "benefit", id: lunch.id };
  const common = { passId: pass.id, scannerId: "telefono", scannedAt: new Date().toISOString() };
  const qr = await qrImpreso(event.id, pass.id);
  const entry = (clientId) => noteScanItem(repo, event, { kind: "gate" }, { ...common, clientId, action: "checkin", via: "manual" });
  const redeem = (clientId) => noteScanItem(repo, event, table, { ...common, clientId, qr, action: "redeem", benefitId: lunch.id });
  const visit = async (clientId) => (await processScanItems(repo, event, booth, [{ ...common, clientId, qr, action: "visit" }]))[0];
  const snapshot = () => buildSnapshot(repo, { event, ...booth, stand });
  const panelPass = async () => (await getPanelState(event, repo)).passes.find((p) => p.id === pass.id);
  const { slug } = event;
  const key = await getOrCreateOrganizerKey(event.id);
  const headers = { cookie: `${panelCookieName(slug)}=${encodeURIComponent(key)}` };
  const revoke = async () => POST(await pedido(`http://localhost/api/admin/${slug}/baja`, { body: { passId: pass.id }, headers }), { params: Promise.resolve({ slug }) });

  assert.equal((await entry("entrada")).status, "noted");
  assert.equal((await redeem("canje")).status, "noted");
  assert.equal((await visit("visita")).status, "synced");
  assert.equal((await snapshot()).stand.visits.length, 1);
  await answerConsent(pass.id, stand.id, "granted");
  await saveContactNote(stand.id, pass.id, { rating: 4 });
  assert.equal((await getStandPanel(stand.id)).contacts[0].rating, 4);
  assert.equal((await panelPass()).revokedAt, undefined);
  assert.equal((await revoke()).status, 503);
  assert.equal((await repo.listCheckIns(event.id)).length, 1);
  assert.equal((await repo.listRedemptions(event.id)).length, 1);

  // Sin la tabla de celulares (028), el escáner abre y sincroniza igual, y el panel no lista ninguno.
  assert.equal(await reopenScanner(event.id, "PUERTA", "telefono"), true);
  assert.equal(await markScannerSeen(event.id, "PUERTA", "telefono"), true);
  assert.equal(await revokeScanner(event.id, "PUERTA", "telefono"), false);
  assert.deepEqual(await scannerSessionsByEvent(event.id), []);

  const report = await migratePostgres(db, migrations);
  assert.ok(report.applied.includes("026-baja.sql"));
  assert.ok(report.applied.includes("028-sesiones-escaneres.sql"));
  await reopenScanner(event.id, "PUERTA", "telefono");
  assert.equal(await revokeScanner(event.id, "PUERTA", "telefono"), true);
  assert.equal(await markScannerSeen(event.id, "PUERTA", "telefono"), false);
  assert.equal((await panelPass()).revokedAt, null);
  assert.equal((await revoke()).status, 200);
  assert.ok((await panelPass()).revokedAt);
  assert.deepEqual((await getStandPanel(stand.id)).contacts, []);
  await assert.rejects(saveContactNote(stand.id, pass.id, { rating: 3 }), { code: "no_consent" });
  assert.equal((await entry("otra-entrada")).status, "rejected");
  assert.equal((await redeem("otro-canje")).status, "rejected");
  assert.equal((await visit("otra-visita")).status, "rejected");
  assert.deepEqual((await snapshot()).stand.visits, []);
  assert.equal((await entry("entrada")).status, "noted");
  assert.equal((await redeem("canje")).status, "noted");
  assert.equal((await visit("visita")).status, "synced");
});
