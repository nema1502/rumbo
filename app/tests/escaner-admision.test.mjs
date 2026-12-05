// La admisión reserva un canje pendiente sin tocar la puerta ni el espejo de lecturas sin red.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo, ClientIdTaken, InvalidScannedAt } = await import("../src/server/repo.ts");
const { closeDb } = await import("../src/server/base/index.ts");
const repo = getRepo();
after(closeDb);

async function escenario(stock = 1) {
  const datos = await eventoDePrueba(repo, { slug: randomUUID() });
  await repo.updateBenefit(datos.lunch.id, { stock });
  const { pass: ana } = await paseDePrueba(repo, datos);
  const { pass: beto } = await paseDePrueba(repo, datos);
  const input = (pass = ana, clientId = randomUUID()) => ({
    eventId: datos.event.id, passId: pass.id, benefitId: datos.lunch.id,
    clientId, scannerId: "mesa", scannedAt: "2026-05-01T12:00:00.000Z", via: "printed",
  });
  return { ...datos, ana, beto, input };
}

async function estado(s) {
  return {
    rows: await repo.listRedemptions(s.event.id),
    count: await repo.countRedeemed(s.lunch.id),
    stats: await repo.getEventStats(s.event.id),
    checkins: await repo.listCheckIns(s.event.id),
    passes: await repo.listPasses(s.event.id),
  };
}

for (const concurrente of [false, true]) {
  test(`mismo pase con clientIds distintos, ${concurrente ? "simultáneo" : "secuencial"}: un solo canje`, async () => {
    const s = await escenario(null);
    const first = repo.admitRedemption(s.input());
    const results = concurrente
      ? await Promise.all([first, repo.admitRedemption(s.input())])
      : [await first, await repo.admitRedemption(s.input())];
    assert.deepEqual(results.map(r => r.status).sort(), ["accepted", "duplicate"]);
    const accepted = results.find(r => r.status === "accepted").redemption;
    assert.deepEqual(results.find(r => r.status === "duplicate"), { status: "duplicate", at: accepted.scannedAt });
    assert.deepEqual(await repo.listRedemptions(s.event.id), [accepted]);
    assert.equal(await repo.countRedeemed(s.lunch.id), 1);
    const before = await estado(s);
    assert.deepEqual(await repo.admitRedemption(s.input()), { status: "duplicate", at: accepted.scannedAt });
    assert.deepEqual(await estado(s), before, "rechazar no cambia registros, contadores ni la puerta");
  });

  test(`última unidad para dos pases, ${concurrente ? "simultáneo" : "secuencial"}: uno entra y otro no tiene stock`, async () => {
    const s = await escenario();
    const first = repo.admitRedemption(s.input());
    const results = concurrente
      ? await Promise.all([first, repo.admitRedemption(s.input(s.beto))])
      : [await first, await repo.admitRedemption(s.input(s.beto))];
    assert.deepEqual(results.map(r => r.status).sort(), ["accepted", "exhausted"]);
    assert.deepEqual(results.find(r => r.status === "exhausted"), { status: "exhausted" });
    const winner = results.find(r => r.status === "accepted").redemption;
    assert.deepEqual(await repo.listRedemptions(s.event.id), [winner]);
    assert.equal(await repo.countRedeemed(s.lunch.id), 1);
    assert.equal((await repo.getEventStats(s.event.id)).pendingSync, 1);
    const before = await estado(s);
    const loser = winner.passId === s.ana.id ? s.beto : s.ana;
    assert.deepEqual(await repo.admitRedemption(s.input(loser)), { status: "exhausted" });
    assert.deepEqual(await estado(s), before);
  });
}

test("el mismo clientId simultáneo o secuencial devuelve la misma fila incluso sin stock", async () => {
  const s = await escenario();
  const input = s.input();
  const [one, two] = await Promise.all([repo.admitRedemption(input), repo.admitRedemption(input)]);
  assert.equal(one.status, "accepted");
  assert.deepEqual(two, one);
  assert.equal(one.redemption.scannerId, input.scannerId);
  assert.equal(one.redemption.scannedAt, input.scannedAt);
  assert.equal(one.redemption.via, input.via);
  assert.equal(one.redemption.synced, false);
  assert.equal(one.redemption.duplicate, false);
  assert.equal(one.redemption.txHash, null);
  assert.ok(one.redemption.receivedAt);
  const before = await estado(s);
  assert.deepEqual(await repo.admitRedemption({ ...input, scannerId: "otra mesa" }), one);
  assert.deepEqual(await estado(s), before);
});

test("un clientId ajeno nunca entrega el canje de otro pase, beneficio o evento", async () => {
  const s = await escenario();
  const other = await escenario();
  const input = s.input();
  await repo.admitRedemption(input);
  const before = [await estado(s), await estado(other)];
  for (const bad of [
    { ...input, passId: s.beto.id },
    { ...input, benefitId: other.lunch.id },
    { ...other.input(), clientId: input.clientId },
  ]) {
    await assert.rejects(repo.admitRedemption(bad), { name: "ClientIdTaken", message: new ClientIdTaken(input.clientId).message });
    assert.deepEqual([await estado(s), await estado(other)], before);
  }
});

test("pase y beneficio deben pertenecer al evento; desconocidos tampoco reservan", async () => {
  const s = await escenario();
  const other = await escenario();
  const before = [await estado(s), await estado(other)];
  for (const bad of [
    { ...s.input(), passId: other.ana.id },
    { ...s.input(), benefitId: other.lunch.id },
    { ...s.input(), eventId: other.event.id },
    { ...s.input(), passId: "NOEXISTE" },
    { ...s.input(), benefitId: randomUUID() },
  ]) {
    assert.deepEqual(await repo.admitRedemption(bad), { status: "invalid" });
    assert.deepEqual([await estado(s), await estado(other)], before);
  }
});

test("stock cero no admite; sin tope admite a ambos, sin cambiar la puerta", async () => {
  const s = await escenario(0);
  const before = await estado(s);
  assert.deepEqual(await repo.admitRedemption(s.input()), { status: "exhausted" });
  assert.deepEqual(await estado(s), before);
  await repo.updateBenefit(s.lunch.id, { stock: null });
  const results = await Promise.all([repo.admitRedemption(s.input()), repo.admitRedemption(s.input(s.beto))]);
  assert.deepEqual(results.map(r => r.status), ["accepted", "accepted"]);
  assert.equal(await repo.countRedeemed(s.lunch.id), 2);
  assert.deepEqual(await repo.listCheckIns(s.event.id), before.checkins);
  assert.deepEqual(await repo.listPasses(s.event.id), before.passes);
});

test("dobles no consumen stock ni bloquean el pase; el clientId histórico sigue siendo idempotente", async () => {
  const s = await escenario();
  const input = s.input();
  const old = await repo.recordRedemption(input);
  const marked = await repo.markRedemption(old.id, { duplicate: true, synced: true });
  assert.equal(await repo.countRedeemed(s.lunch.id), 0);
  assert.deepEqual(await repo.admitRedemption(input), { status: "accepted", redemption: marked });
  assert.equal((await repo.admitRedemption(s.input())).status, "accepted");
  assert.equal(await repo.countRedeemed(s.lunch.id), 1);
  assert.equal((await repo.listRedemptions(s.event.id)).length, 2);
});

test("el tope cuenta personas, no filas históricas repetidas del mismo pase", async () => {
  const s = await escenario(2);
  await repo.recordRedemption(s.input());
  await repo.recordRedemption(s.input());
  assert.equal(await repo.countRedeemed(s.lunch.id), 1);
  assert.equal((await repo.admitRedemption(s.input(s.beto))).status, "accepted");
  assert.equal(await repo.countRedeemed(s.lunch.id), 2);
  assert.equal((await repo.listRedemptions(s.event.id)).length, 3);
});

test("fecha inválida no deja fila ni cambia contadores", async () => {
  const s = await escenario();
  const before = await estado(s);
  const bad = "2026-02-30T12:00:00.000Z";
  await assert.rejects(repo.admitRedemption({ ...s.input(), scannedAt: bad }), {
    name: "InvalidScannedAt", message: new InvalidScannedAt(bad).message,
  });
  assert.deepEqual(await estado(s), before);
});

test("PRESERVE: el espejo sigue anotando sin tope, conserva metadatos y clientId", async () => {
  const s = await escenario(0);
  const input = s.input();
  const first = await repo.recordRedemption(input);
  assert.deepEqual(await repo.recordRedemption(input), first);
  assert.equal(first.scannedAt, input.scannedAt);
  assert.equal(first.scannerId, input.scannerId);
  assert.equal(first.via, input.via);
  const second = await repo.recordRedemption(s.input());
  assert.notEqual(first.id, second.id);
  assert.equal((await repo.listRedemptions(s.event.id)).length, 2);
  assert.equal(await repo.countRedeemed(s.lunch.id), 1);
  await assert.rejects(repo.recordRedemption({ ...input, passId: s.beto.id }), ClientIdTaken);
  const checkin = await repo.recordCheckIn(input);
  assert.deepEqual(await repo.recordCheckIn(input), checkin);
  assert.deepEqual(await repo.listCheckIns(s.event.id), [checkin]);
});
