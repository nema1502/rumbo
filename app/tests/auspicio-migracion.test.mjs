// La 044 entra en una base que ya tiene un auspicio abierto con la cuenta de prueba, y no le cambia nada. Antes de aplicarla, con el
// código nuevo ya desplegado, lo de siempre anda y lo nuevo contesta que no hay. En SQLite la tabla del pozo se arma de nuevo, y en
// Postgres solo deja de pedir la llave: los dos caminos se prueban con la misma cuenta.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR, MOTOR, entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

const dir = join(entornoDePrueba(), "hasta-043");
const [variable, carpeta] = MOTOR === "sqlite" ? ["RUMBO_MIGRATIONS_DIR", "migrations"] : ["RUMBO_PG_MIGRATIONS_DIR", "migrations-pg"];
const todas = join(APP_DIR, "src", "server", carpeta);
mkdirSync(dir);
for (const file of readdirSync(todas).filter((f) => f.endsWith(".sql") && f < "044")) copyFileSync(join(todas, file), join(dir, file));
process.env[variable] = dir;
const { closeDb, getDb } = await import("../src/server/base/index.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { sponsorshipState } = await import("../src/server/presencia/pozo-evento.ts");
const { invitedTo, phoneTablesReady } = await import("../src/server/presencia/celular/tablas.ts");
const { cancelInvite } = await import("../src/server/presencia/celular/invitacion.ts");

test("un auspicio abierto antes de la 044 queda igual, y después puede haber otro sin llave", { skip: MOTOR === "postgres" && "la base de esa corrida ya viene migrada" }, async (t) => {
  t.after(closeDb);
  const { event } = await eventoDePrueba(getRepo());
  const auspicia = Keypair.random();
  await T.chooseGate(event.id);
  await T.setGateContract(event.id, { contractId: "CPUERTA", poolContract: "CPOZO", closesAt: "2030-01-01T00:00:00.000Z" });
  await T.saveEventPool({ eventId: event.id, sponsor: auspicia.publicKey(), secret: auspicia.secret(), perPerson: 15_000_000n, maxPeople: 20, advance: 5_000_000n });
  await T.markEventPool(event.id, { station: 1, openTx: "abre", poolId: 7, paidTx: "pago" });
  const antes = await T.getEventPool(event.id);
  // En SQLite no hay un rato sin migrar: se aplica al abrir. En Postgres el código nuevo puede correr antes.
  if (MOTOR !== "sqlite") {
    assert.deepEqual([await phoneTablesReady(), await invitedTo(event.id)], [false, null]);
    assert.equal((await sponsorshipState(event.id, { chain: false })).authorizedBy, "panel");
    assert.deepEqual(await cancelInvite(event.id), { ok: false, error: "no_gate" });
  }

  process.env[variable] = todas;
  if (MOTOR === "sqlite") await closeDb();
  else await migratePostgres(getDb(), todas);
  assert.deepEqual(await T.getEventPool(event.id), antes);
  assert.deepEqual([await T.sponsorSecret(event.id), await phoneTablesReady()], [auspicia.secret(), true]);
  const { status, authorizedBy, invite, terms } = await sponsorshipState(event.id, { chain: false });
  assert.deepEqual([status, authorizedBy, invite, terms], ["open", "panel", null, { perPerson: 1.5, maxPeople: 20, advance: 0.5 }]);

  const otro = (await eventoDePrueba(getRepo())).event;
  await T.savePhonePool({ eventId: otro.id, sponsor: "G", perPerson: 1n, maxPeople: 1, advance: 0n, station: 2, openTx: "x", poolId: 8, createdAt: antes.createdAt });
  assert.equal((await T.getEventPool(otro.id)).heldBy, "phone");
  // Borrar el evento se lleva su pozo, como antes.
  await getDb().run("DELETE FROM events WHERE id = ?", [event.id]);
  assert.equal(await T.getEventPool(event.id), null);
});
