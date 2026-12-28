import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ORGANIZER_COOKIE, sessionIdOf } = await import("../src/server/organizador.ts");
const { getOrCreateAccessKey, newAccessKey } = await import("../src/server/evento/acceso.ts");
const { POST } = await import("../src/app/api/personaje/route.ts");
const { accountCharacter, passCharacter, eventCharacters, applyAccountCharacter } = await import("../src/server/personaje.ts");
const repo = getRepo();
const code = "16h132";

async function post(body, status, headers = {}) {
  const res = await POST(await pedido("http://localhost/api/personaje", { body, headers }));
  assert.equal(res.status, status);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { ok: status === 200 });
}

async function cuenta() {
  const organizer = await repo.upsertOrganizer({ publicKey: newAccessKey(), provider: "pollar" });
  const token = newAccessKey();
  await repo.createOrganizerSession({ id: sessionIdOf(token), organizerId: organizer.id, expiresAt: new Date(Date.now() + 60000).toISOString() });
  return { organizer, cookie: `${ORGANIZER_COOKIE}=${token}` };
}

test("la sesión alcanza solo los pases publicados y vigentes de la cuenta o del correo confirmado", async () => {
  const { organizer, cookie } = await cuenta();
  const account = organizer.publicKey;
  const evento = await eventoDePrueba(repo);
  const propio = await paseDePrueba(repo, evento, { account });
  const correo = await paseDePrueba(repo, evento);
  const ajeno = await paseDePrueba(repo, evento);
  await repo.linkWallet({ personId: ajeno.person.id, provider: "pollar", publicKey: account });
  const baja = await paseDePrueba(repo, await eventoDePrueba(repo), { account });
  await repo.revokePass(baja.pass.eventId, baja.pass.id);
  const borrador = await paseDePrueba(repo, await eventoDePrueba(repo), { account });
  await repo.updateEvent(borrador.pass.eventId, { published: false });
  const { event, ticket } = await eventoDePrueba(repo);
  const pendiente = await repo.createPass({ eventId: event.id, ticketTypeId: ticket.id, personId: propio.person.id, account, status: "pending" });
  globalThis.__rumboPollarPerson = async () => ({ kind: "confirmed", email: correo.person.email });
  await post({ code }, 401);
  await post({ code }, 200, { cookie });
  assert.equal(await accountCharacter(organizer.id), code);
  assert.deepEqual(await eventCharacters(evento.event.id), new Map([[propio.pass.id, code], [correo.pass.id, code]]));
  for (const pass of [baja.pass, borrador.pass, pendiente]) {
    assert.equal(await passCharacter(pass.id), null);
    await post({ code, passId: pass.id, key: await getOrCreateAccessKey(pass.id) }, 404);
  }
  for (const body of [{}, { code: 100000 }, { code: "100003" }, { code: null, organizerId: organizer.id }, { code: null, email: ajeno.person.email }]) {
    await post(body, 400, { cookie });
  }
  await post({ code: null }, 403, { cookie, origin: "https://otro.example" });
  assert.equal(await accountCharacter(organizer.id), code);
  const futuro = await paseDePrueba(repo, await eventoDePrueba(repo), { account });
  await applyAccountCharacter(organizer, futuro.pass.id);
  await applyAccountCharacter(organizer, ajeno.pass.id);
  assert.equal(await passCharacter(futuro.pass.id), code);
  assert.equal(await passCharacter(ajeno.pass.id), null);
  globalThis.__rumboPollarPerson = async () => ({ kind: "unavailable" });
  await post({ code: null }, 200, { cookie });
  assert.equal(await accountCharacter(organizer.id), null);
  assert.equal(await passCharacter(futuro.pass.id), null);
  assert.deepEqual(await eventCharacters(evento.event.id), new Map([[correo.pass.id, code]]));
});

test("la clave solo cambia su pase; la sesión no reemplaza una clave incorrecta", async () => {
  const { organizer, cookie } = await cuenta();
  const evento = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, evento, { account: organizer.publicKey });
  const auth = { passId: pass.id, key: await getOrCreateAccessKey(pass.id) };
  await post({ ...auth, code }, 200, { cookie });
  assert.equal(await accountCharacter(organizer.id), null);
  await applyAccountCharacter(organizer, pass.id);
  await post({ ...auth, code: "" }, 400);
  await post({ ...auth, key: newAccessKey(), code: null }, 404, { cookie });
  await post({ ...auth, passId: "ZZZZZZZZ", code: null }, 404);
  assert.equal(await passCharacter(pass.id), code);
  await post({ ...auth, code: null }, 200);
  assert.equal(await passCharacter(pass.id), null);
  await post({ ...auth, code }, 200);
  await repo.revokePass(pass.eventId, pass.id);
  await post({ ...auth, code: null }, 404);
  assert.deepEqual(await eventCharacters(pass.eventId), new Map());
});

test("si deja de estar publicado entre la validación y la escritura no confirma un cambio inexistente", async t => {
  const { getDb } = await import("../src/server/base/index.ts");
  const evento = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, evento);
  const auth = { passId: pass.id, key: await getOrCreateAccessKey(pass.id) };
  await post({ ...auth, code }, 200);
  const db = getDb();
  const transaction = db.transaction.bind(db);
  let interrupted = false;
  // Simula la segunda instantánea de READ COMMITTED, incluso en los motores de una conexión.
  t.mock.method(db, "transaction", fn => transaction(async tx => {
    const run = tx.run.bind(tx);
    const hook = t.mock.method(tx, "run", async (sql, params) => {
      if (!interrupted && sql.includes("INSERT INTO pass_characters")) {
        interrupted = true;
        await run("UPDATE events SET published = FALSE WHERE id = ?", [pass.eventId]);
      }
      return run(sql, params);
    });
    try { return await fn(tx); } finally { hook.mock.restore(); }
  }));
  await post({ ...auth, code: "100000" }, 404);
  assert.equal(interrupted, true);
  assert.equal(await passCharacter(pass.id), code);
  await repo.updateEvent(pass.eventId, { published: true });
  await post({ ...auth, code: "100000" }, 200);
  assert.equal(await passCharacter(pass.id), "100000");
});
