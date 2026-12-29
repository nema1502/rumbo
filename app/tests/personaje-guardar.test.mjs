import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ORGANIZER_COOKIE, sessionIdOf } = await import("../src/server/organizador.ts");
const { getOrCreateAccessKey, newAccessKey } = await import("../src/server/evento/acceso.ts");
const { POST } = await import("../src/app/api/personaje/route.ts");
const { accountCharacter, passCharacter, eventCharacters, applyAccountCharacter, carryToAccount } = await import("../src/server/personaje.ts");
const repo = getRepo();
const code = "2644010302";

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
  for (const body of [{}, { code: 2000000000 }, { code: "2000000003" }, { code: null, organizerId: organizer.id }, { code: null, email: ajeno.person.email }]) {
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
  await post({ ...auth, code }, 200);
  assert.equal(await accountCharacter(organizer.id), null, "con el enlace solo, la cuenta de nadie cambia");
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

const other = "20530a0000";

/** Lo de la cuenta llega después de contestar: se mira hasta que está. */
async function soon(check) {
  for (let i = 0; ; i++) {
    try {
      return await check();
    } catch (error) {
      if (i === 400) throw error;
      await new Promise((done) => setTimeout(done, 5));
    }
  }
}

test("con la cuenta abierta, lo que se arma en una credencial llega a la cuenta y a las demás que son suyas, y vestir la de otra persona no la toca", async () => {
  globalThis.__rumboPollarPerson = async () => ({ kind: "no_email" });
  const { organizer, cookie } = await cuenta();
  const mine = [await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey }), await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey })];
  const friend = await paseDePrueba(repo, await eventoDePrueba(repo));
  const auth = async ({ pass }) => ({ passId: pass.id, key: await getOrCreateAccessKey(pass.id) });
  /** Lo que hay en la cuenta y en sus dos credenciales. */
  const everywhere = async () => [await accountCharacter(organizer.id), ...(await Promise.all(mine.map(({ pass }) => passCharacter(pass.id))))];
  await post({ ...(await auth(mine[0])), code }, 200, { cookie });
  await soon(async () => assert.deepEqual(await everywhere(), [code, code, code]));
  // Le prestó el celular a alguien: su cuenta sigue abierta, y la credencial es de otra persona
  await post({ ...(await auth(friend)), code: other }, 200, { cookie });
  assert.equal(await passCharacter(friend.pass.id), other);
  assert.equal(await carryToAccount(organizer, friend.pass.id), false);
  assert.deepEqual(await everywhere(), [code, code, code]);
  await post({ ...(await auth(mine[1])), code: null }, 200, { cookie });
  await soon(async () => assert.deepEqual(await everywhere(), [null, null, null]));
});

test("guardar no espera a que Pollar conteste de quién es la cuenta; y si en el medio se vistió de nuevo, a la cuenta llega lo último", async (t) => {
  t.after(() => { globalThis.__rumboPollarPerson = async () => ({ kind: "no_email" }); });
  let answer;
  const slow = new Promise((done) => (answer = done));
  globalThis.__rumboPollarPerson = () => slow;
  const { organizer, cookie } = await cuenta();
  const { pass } = await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey });
  const auth = { passId: pass.id, key: await getOrCreateAccessKey(pass.id) };
  await post({ ...auth, code }, 200, { cookie });
  await post({ ...auth, code: other }, 200, { cookie });
  assert.deepEqual([await passCharacter(pass.id), await accountCharacter(organizer.id)], [other, null], "ya contestó, y la cuenta todavía no lo sabe");
  answer({ kind: "no_email" });
  await soon(async () => assert.equal(await accountCharacter(organizer.id), other));
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([await passCharacter(pass.id), await accountCharacter(organizer.id)], [other, other]);
});

test("si la cuenta no se puede poner al día, lo que armó igual queda en la credencial", async (t) => {
  globalThis.__rumboPollarPerson = async () => { throw new Error("sin respuesta"); };
  t.after(() => { globalThis.__rumboPollarPerson = async () => ({ kind: "unavailable" }); });
  const { mock } = t.mock.method(console, "warn", () => {});
  const { organizer, cookie } = await cuenta();
  const { pass } = await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey });
  await post({ passId: pass.id, key: await getOrCreateAccessKey(pass.id), code }, 200, { cookie });
  await soon(() => assert.equal(mock.callCount(), 1));
  assert.equal(await passCharacter(pass.id), code);
  assert.equal(await accountCharacter(organizer.id), null);
});

test("lo que armó con el enlace, sin entrar, lo hereda en el evento que viene; el que eligió en la cuenta manda", async () => {
  globalThis.__rumboPollarPerson = async () => ({ kind: "no_email" });
  const { organizer, cookie } = await cuenta();
  const first = await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey });
  await applyAccountCharacter(organizer, first.pass.id);
  assert.equal(await passCharacter(first.pass.id), null, "sin nada elegido, sigue el de su nombre");
  await post({ passId: first.pass.id, key: await getOrCreateAccessKey(first.pass.id), code: other }, 200);
  const next = await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey });
  const friend = await paseDePrueba(repo, await eventoDePrueba(repo));
  for (const { pass } of [next, friend]) await applyAccountCharacter(organizer, pass.id);
  assert.deepEqual([await passCharacter(next.pass.id), await passCharacter(friend.pass.id)], [other, null]);
  await post({ code }, 200, { cookie });
  const last = await paseDePrueba(repo, await eventoDePrueba(repo), { account: organizer.publicKey });
  await applyAccountCharacter(organizer, last.pass.id);
  assert.equal(await passCharacter(last.pass.id), code);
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
  await post({ ...auth, code: "2000000000" }, 404);
  assert.equal(interrupted, true);
  assert.equal(await passCharacter(pass.id), code);
  await repo.updateEvent(pass.eventId, { published: true });
  await post({ ...auth, code: "2000000000" }, 200);
  assert.equal(await passCharacter(pass.id), "2000000000");
});
