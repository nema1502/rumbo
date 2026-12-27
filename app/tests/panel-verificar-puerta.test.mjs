import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const puerta = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = puerta.secret();
const { getRepo } = await import("../src/server/repo.ts");
const { refreshFromChain, getLastChainSync } = await import("../src/server/panel.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { chooseGate, setGateContract, addGatePass } = await import("../src/server/presencia/tablas.ts");

test("verificar marca solo la puerta equivocada, conserva los números y reconoce la puerta de dos firmas", async (t) => {
  const repo = getRepo();
  const { event } = await eventoDePrueba(repo);
  await repo.createTicketType({ eventId: event.id, name: "Equipo", priceUsdc: 0, contractId: "CEQUIPO" });
  await repo.createTicketType({ eventId: event.id, name: "Invitados", priceUsdc: 0, contractId: "COTRO" });
  await chooseGate(event.id);
  await setGateContract(event.id, { contractId: "CPUERTA", poolContract: "CPOZO", closesAt: event.startsAt });
  await addGatePass(event.id, "CPRUEBA");
  const gates = { CPRUEBA: "CPUERTA", CEQUIPO: puerta.publicKey(), COTRO: Keypair.random().publicKey() };
  t.mock.method(rumboPass, "info", async (id) => ({ gate: gates[id], issued: 4, checked_in: 1 }));
  t.mock.method(rumboPass, "attendees", async () => ["GASISTENTE"]);
  const result = await refreshFromChain(event, repo);
  assert.deepEqual(Object.fromEntries(result.contracts.map((c) => [c.contractId, c.error])), { CPRUEBA: null, CEQUIPO: null, COTRO: "gate_mismatch" });
  assert.deepEqual(result.errors, ["Invitados: gate_mismatch"]);
  assert.equal(result.contracts.find((c) => c.contractId === "COTRO").issued, 4);
  assert.equal(result.unknownOnChain, 3);
  assert.deepEqual(await getLastChainSync(event.id), result);
});

test("si no se puede leer la puerta, la verificación parcial conserva las cifras sin señalar otra puerta", async (t) => {
  const { getDb } = await import("../src/server/base/index.ts");
  const repo = getRepo();
  const { event } = await eventoDePrueba(repo);
  const db = getDb();
  const one = db.one.bind(db);
  t.mock.method(db, "one", async (sql, ...args) => {
    if (sql.includes("FROM event_gates")) throw new Error("puerta no disponible");
    return one(sql, ...args);
  });
  t.mock.method(rumboPass, "info", async () => ({ gate: "CPUERTA", issued: 4, checked_in: 1 }));
  t.mock.method(rumboPass, "attendees", async () => ["GASISTENTE"]);
  const result = await refreshFromChain(event, repo);
  assert.deepEqual(result.errors, ["gate: unavailable"]);
  assert.deepEqual(result.contracts.map((c) => [c.error, c.issued, c.checkedIn, c.attendees]), [[null, 4, 1, 1]]);
  assert.equal(result.unknownOnChain, 1);
  assert.deepEqual(await getLastChainSync(event.id), result);
});
