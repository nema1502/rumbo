import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { eligible, project } = await import("../src/server/perfil/evidence.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { saveBadge, saveCollection } = await import("../src/server/insignia/tabla.ts");
const { StrKey } = await import("@stellar/stellar-sdk");
const organizer = { id: "dueña", publicKey: "GCUENTA" };
const email = "cuenta@example.org";
globalThis.__rumboPollarPerson = async () => ({ kind: "confirmed", email });
const text = { name: "Sol", bio: "", community: "Club" };
const hash = "a".repeat(64);

function escenario() {
  const event = { id: "uno", slug: "fiesta", name: "Fiesta", published: true, listOnly: false, organizerId: organizer.id,
    startsAt: "2026-01-01T01:00:00Z", endsAt: null, timezone: "UTC", organizerName: email };
  const events = [event, { ...event, id: "dos", slug: "otro", organizerId: "otra" }, { ...event, id: "tres", slug: "draft", published: false }];
  const pass = { id: "privado", eventId: event.id, status: "checked_in", diet: "privada", account: organizer.publicKey };
  const passes = [pass, { ...pass, id: "otro" }, { ...pass, id: "sin-entrada", status: "active" }, { ...pass, id: "borrador", eventId: "tres" }];
  const input = { ...text, passIds: [...passes.map(p => p.id), "ajeno"], eventIds: events.map(e => e.id) };
  const repo = {
    supportsListOnly: async () => true,
    listEvents: async () => events,
    getPersonByEmail: async address => address === email ? { id: "persona" } : null,
    listPassesOf: async owner => {
      assert.deepEqual(owner, { personId: "persona", account: organizer.publicKey });
      return passes;
    },
    listPasses: async id => passes.filter(p => p.eventId === id),
    listCheckInsForPass: async () => [],
  };
  return { repo, event, passes, input };
}

test("solo entradas propias y eventos creados; una isla por evento y el total de puerta, sin datos privados", async () => {
  const { repo, input, passes } = escenario();
  assert.deepEqual(await project(repo, organizer, { ...text, passIds: [], eventIds: [] }), { ...text, badges: [], events: [] });
  const { badges, events } = await project(repo, organizer, input);
  assert.equal(badges.length, 1);
  assert.deepEqual(Object.keys(badges[0].island).sort(), ["look", "places"]);
  assert.deepEqual(badges[0], { name: "Fiesta", island: badges[0].island });
  assert.equal(events.length, 1);
  assert.equal(events[0].entered, 2);
  assert.equal(events[0].href, "/e/fiesta");
  assert.doesNotMatch(JSON.stringify({ badges, events }), /@|privad|GCUENTA|\?k=|\?c=/);
  passes[0].revokedAt = "ayer";
  assert.deepEqual((await project(repo, organizer, { ...input, passIds: ["privado", "ajeno"] })).badges, []);
});

test("cada lectura respeta la lista del panel y del entorno, como la página de eventos; sin la columna no se muestra nada", async (t) => {
  t.mock.method(console, "warn", () => {});
  const { repo, input, event } = escenario();
  const hidden = async () => {
    assert.deepEqual(await eligible(repo, organizer), { passes: [], events: [] });
    assert.deepEqual(await project(repo, organizer, input), { ...text, badges: [], events: [] });
  };
  try {
    process.env.RUMBO_LIST_ONLY_EVENTS = "draft";
    assert.equal((await eligible(repo, organizer)).events.length, 1);
    event.name = email;
    await hidden();
    event.name = "Fiesta";
    event.listOnly = true;
    await hidden();
    event.listOnly = false;
    process.env.RUMBO_LIST_ONLY_EVENTS = "fiesta";
    await hidden();
    // Una dirección que ya no es de nadie no protege a ningún evento: no puede vaciar los perfiles de todo el mundo
    process.env.RUMBO_LIST_ONLY_EVENTS = "desconocido";
    assert.equal((await eligible(repo, organizer)).events.length, 1);
    event.name = "Meetup @ Santa Cruz";
    assert.deepEqual((await eligible(repo, organizer)).events.map(({ name }) => name), [event.name], "una arroba suelta no es un correo");
    event.name = "Fiesta";
    delete process.env.RUMBO_LIST_ONLY_EVENTS;
    repo.supportsListOnly = async () => false;
    await hidden();
  } finally {
    delete process.env.RUMBO_LIST_ONLY_EVENTS;
  }
});

test("si la cuenta no se puede confirmar se avisa que puede faltar algo", async (t) => {
  const { repo } = escenario();
  repo.listPassesOf = async () => [];
  assert.ok(!("isPartial" in (await eligible(repo, organizer))));
  t.mock.method(globalThis, "__rumboPollarPerson", async () => ({ kind: "unavailable" }));
  assert.equal((await eligible(repo, organizer)).isPartial, true);
});

test("quien pidió que borren sus datos de un evento sale de su propia página, y el borrado de rutina no le saca la insignia", async () => {
  const { getDb } = await import("../src/server/base/index.ts");
  const repo = getRepo();
  const sample = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, sample, { email });
  await repo.updatePass(pass.id, { status: "checked_in" });
  const input = { ...text, passIds: [pass.id], eventIds: [] };
  const names = async () => (await project(repo, organizer, input)).badges.map(({ name }) => name);
  assert.deepEqual(await names(), [sample.event.name]);
  await getDb().run("INSERT INTO retention_pass (pass_id, erased_at) VALUES (?, ?)", [pass.id, "2026-12-01T00:00:00.000Z"]);
  assert.deepEqual(await names(), [sample.event.name]);
  await getDb().run("UPDATE retention_pass SET requested_at = ? WHERE pass_id = ?", ["2026-12-01T00:00:00.000Z", pass.id]);
  assert.deepEqual(await names(), []);
  assert.ok(!(await eligible(repo, organizer)).passes.some(({ id }) => id === pass.id), "el editor tampoco la ofrece");
});

test("un cambio a solo por lista durante la consulta oculta insignias y eventos en esa misma lectura", async () => {
  for (const method of ["listPassesOf", "listCheckInsForPass", "listPasses"]) {
    const { repo, input } = escenario();
    const list = repo.listEvents;
    let hidden = false;
    repo.listEvents = async () => (await list()).map(event => ({ ...event, listOnly: hidden }));
    const original = repo[method];
    repo[method] = async (...args) => {
      hidden = true;
      return original(...args);
    };
    assert.deepEqual(await project(repo, organizer, input), { ...text, badges: [], events: [] }, method);
  }
});

test("solo transacción sincronizada y no duplicada; una insignia de la colección correcta tiene prioridad", async () => {
  const repo = getRepo();
  const sample = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, sample, { email });
  await repo.updatePass(pass.id, { status: "checked_in" });
  const input = { ...text, passIds: [pass.id], eventIds: [] };
  const scan = { scannedAt: "ayer", synced: true, duplicate: false, txHash: hash };
  const scans = [{ ...scan, synced: false }, { ...scan, duplicate: true }];
  const source = Object.create(repo);
  source.listCheckInsForPass = async () => scans;
  const badge = async () => (await project(source, organizer, input)).badges[0];
  assert.equal((await badge()).proofHref, undefined);
  scans.push(scan);
  assert.equal((await badge()).proofHref, `https://stellar.expert/explorer/testnet/tx/${hash}`);
  const contract = StrKey.encodeContract(Buffer.alloc(32, 1));
  await saveCollection({ contract, eventId: sample.event.id, pass: "CPRUEBA" }, hash);
  await saveBadge({ passId: pass.id, contract, number: 3, wallet: "GPRIVADA", txHash: null });
  const minted = await badge();
  assert.equal(minted.badgeHref, `/insignia/${contract}/3`);
  assert.equal(minted.proofHref, undefined);
  assert.doesNotMatch(JSON.stringify(minted), /GPRIVADA|@/);

  const other = await eventoDePrueba(repo);
  const otherPass = (await paseDePrueba(repo, other, { email })).pass;
  await repo.updatePass(otherPass.id, { status: "checked_in" });
  await saveBadge({ passId: otherPass.id, contract, number: 4, wallet: null, txHash: null });
  input.passIds = [otherPass.id];
  assert.equal((await badge()).badgeHref, undefined, "no enlaza una colección ajena al evento");
});
