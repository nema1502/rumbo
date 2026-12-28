import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const origin = "https://rumbo.example";
process.env.RUMBO_PASSKEY_ORIGIN = origin;
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ORGANIZER_COOKIE, sessionIdOf } = await import("../src/server/organizador.ts");
const service = await import("../src/server/recovery/service.ts");
const db = getDb();
const sent = [];
globalThis.__rumboMailer = { kind: "resend", async send(mail) {
  await db.one("SELECT 1"); // nunca dentro de una transacción
  sent.push(mail);
  return { outcome: "sent", id: "fake" };
} };

async function post(action, body, cookie = "", from = origin) {
  const api = await import(`../src/app/api/recovery/${action}/route.ts`);
  assert.equal(api.GET, undefined);
  const request = await pedido(`${origin}/api/recovery/${action}`, { body, headers: { origin: from, cookie } });
  const response = await api.POST(request);
  assert.equal(response.headers.get("set-cookie"), null);
  return response;
}
const token = action => sent.at(-1).text.match(new RegExp(`/recuperar#${action}=([\\w-]{43})`))[1];
const day = 86400000;

async function repoSession(id, name) {
  const session = await getRepo().createOrganizerSession({ organizerId: id, id: sessionIdOf(name), expiresAt: new Date(Date.now() + day).toISOString() });
  await db.run("INSERT INTO passkey_sessions (session_id) VALUES (?)", [session.id]);
  return { session, cookie: `${ORGANIZER_COOKIE}=${name}` };
}

async function account(name, migrated = false) {
  const repo = getRepo();
  const { id } = await repo.upsertOrganizer({ publicKey: migrated ? name : `passkey:${name}`, provider: migrated ? "pollar" : "passkey" });
  await db.run("INSERT INTO passkey_credentials (id, organizer_id, user_handle, public_key, sign_count) VALUES (?, ?, ?, ?, 0)", [name, id, name, name]);
  return { id, ...await repoSession(id, name) };
}

async function verified(name) {
  const email = `${name}@example.org`;
  const { id, cookie } = await account(name);
  assert.equal((await post("bind", { email }, cookie)).status, 200);
  assert.equal((await post("confirm", { token: token("confirm") }, cookie)).status, 200);
  return { id, email };
}

test("apagado, origen ajeno o sin sesión: no se puede asociar un correo", async () => {
  const body = { email: "test@example.org" };
  process.env.RUMBO_PASSKEY_ORIGIN = "";
  assert.equal((await post("bind", body)).status, 404);
  process.env.RUMBO_PASSKEY_ORIGIN = origin;
  assert.equal((await post("bind", body, "", "https://otro.example")).status, 403);
  assert.equal((await post("bind", body)).status, 401);
  assert.equal(sent.length, 0);
});

test("solo una sesión de llave reciente y su propio enlace asocian una dirección, única e inmutable", async () => {
  const email = "Ana@example.org";
  const { cookie, id, session } = await account("ana");
  const { cookie: other, id: otherId } = await account("other");
  assert.equal((await post("bind", { email }, cookie)).status, 200);
  assert.equal(await service.verifiedAccountEmail(id), null);
  const link = token("confirm");
  assert.equal((await post("start", { token: link })).status, 400);
  assert.equal((await db.one("SELECT token_hash FROM recovery_confirmations WHERE organizer_id = ?", [id])).token_hash.includes(link), false);
  const { cookie: second } = await repoSession(id, "segunda");
  for (const wrong of ["", other, second]) {
    assert.equal((await post("confirm", { token: link }, wrong)).status, 400);
    assert.equal(await service.verifiedAccountEmail(id), null);
  }
  assert.match(sent.at(-1).text, /mismo navegador/);
  assert.match(sent.at(-1).text, /same browser/);
  const confirm = () => post("confirm", { token: link }, cookie);
  assert.deepEqual((await Promise.all([confirm(), confirm()])).map(r => r.status).sort(), [200, 400]);
  assert.equal(await service.verifiedAccountEmail(id), email.toLowerCase());
  assert.equal((await post("bind", { email: "otro@example.org" }, cookie)).status, 400);
  assert.equal((await post("bind", { email }, other)).status, 200);
  assert.equal((await post("confirm", { token: token("confirm") }, other)).status, 400);
  assert.equal(await service.verifiedAccountEmail(otherId), null);
  assert.equal(await service.verifiedAccountEmail(id), email.toLowerCase());
  assert.equal(await db.one("SELECT 1 FROM mail_recipients"), null);
  await db.run("DELETE FROM passkey_sessions WHERE session_id = ?", [session.id]);
  assert.equal((await post("bind", { email }, cookie)).status, 401);
  process.env.RUMBO_PASSKEY_ORIGIN = "http://inseguro.example";
  assert.equal(await service.verifiedAccountEmail(id), null);
  process.env.RUMBO_PASSKEY_ORIGIN = origin;
});

test("no se confirma si venció la sesión original o dejó de ser una sesión de llave", async () => {
  for (const name of ["expirada", "revocada"]) {
    const { id, cookie, session } = await account(name);
    assert.equal((await post("bind", { email: `${name}@example.org` }, cookie)).status, 200);
    if (name === "expirada") await db.run("UPDATE organizer_sessions SET expires_at = ? WHERE id = ?", [new Date(0).toISOString(), session.id]);
    else await db.run("DELETE FROM passkey_sessions WHERE session_id = ?", [session.id]);
    assert.equal((await post("confirm", { token: token("confirm") }, cookie)).status, 400);
    assert.equal(await service.verifiedAccountEmail(id), null);
  }
});

test("sin transporte real o con una confirmación vencida no se habilita la recuperación", async t => {
  const { cookie, id } = await account("pendiente");
  const email = "pendiente@example.org";
  const before = sent.length;
  const fake = globalThis.__rumboMailer;
  try {
    globalThis.__rumboMailer = { ...fake, kind: "dev" };
    assert.equal((await post("bind", { email }, cookie)).status, 503);
    assert.equal(sent.length, before);
  } finally {
    globalThis.__rumboMailer = fake;
  }
  assert.equal((await post("bind", { email }, cookie)).status, 200);
  assert.deepEqual(await (await post("request", { email })).json(), { ok: true });
  assert.equal(sent.length, before + 1);
  const expired = Date.now() + 16 * 60000;
  t.mock.method(Date, "now", () => expired);
  assert.equal((await post("confirm", { token: token("confirm") }, cookie)).status, 400);
  assert.equal(await service.verifiedAccountEmail(id), null);
});

test("la cuenta migrada conserva su correo original y una sesión vieja no puede asociar nada", async t => {
  const { cookie, session } = await account("migrada", true);
  const email = "original@example.org";
  globalThis.__rumboPollarPerson = async () => ({ kind: "confirmed", email });
  t.after(() => { delete globalThis.__rumboPollarPerson; });
  assert.equal((await post("bind", { email: "distinto@example.org" }, cookie)).status, 403);
  assert.equal((await post("bind", { email }, cookie)).status, 200);
  const link = token("confirm");
  await db.run("UPDATE organizer_sessions SET created_at = ? WHERE id = ?", [new Date(Date.now() - 600000).toISOString(), session.id]);
  assert.equal((await post("bind", { email }, cookie)).status, 401);
  await getRepo().deleteOrganizerSession(session.id);
  assert.equal((await post("confirm", { token: link }, cookie)).status, 400);
});

test("pedido indistinguible, aviso antes de la espera, cambio de un solo uso y sin sesión", async t => {
  const { id, email } = await verified("cambio");
  const before = sent.length;
  const request = async address => (await post("request", { email: address })).json();
  assert.deepEqual(await request("nadie@example.org"), { ok: true });
  assert.equal(sent.length, before);
  assert.deepEqual(await request(email), { ok: true });
  const link = token("start");
  assert.equal((await post("confirm", { token: link })).status, 400);
  const start = () => post("start", { token: link });
  const [a, b] = await Promise.all([start(), start()]);
  assert.deepEqual([a.status, b.status].sort(), [200, 400]);
  const { recovery, readyAt } = await (a.ok ? a : b).json();
  assert.match(sent.at(-1).text, /24 horas.*cancel/);
  assert.equal(sent.length, before + 2);
  assert.equal(JSON.stringify(sent).includes(recovery), false);
  assert.equal(JSON.stringify(await db.one("SELECT * FROM recovery_accounts WHERE organizer_id = ?", [id])).includes(recovery), false);
  assert.equal(await service.recoveryOwner(recovery), null);
  const consume = (owner = id) => db.transaction(tx => service.consumeRecovery(tx, recovery, owner));
  t.mock.method(Date, "now", () => readyAt - 1);
  assert.equal(await consume(), false);
  Date.now.mock.mockImplementation(() => readyAt);
  assert.equal(await service.recoveryOwner(recovery), id);
  assert.equal(await consume("otra"), false);
  assert.deepEqual((await Promise.all([consume(), consume()])).sort(), [false, true]);
  assert.equal(await service.recoveryOwner(recovery), null);
  await service.notifyReplacement(id);
  assert.match(sent.at(-1).subject, /Passkey replaced/);
});

test("no se activa tras un aviso fallido ni tras cancelar durante el envío o al cumplirse el plazo", async t => {
  const { id, email } = await verified("cancelar");
  const cancel = () => db.transaction(tx => service.cancelRecovery(tx, id));
  const start = async () => {
    await post("request", { email });
    return post("start", { token: token("start") });
  };
  const send = globalThis.__rumboMailer.send;
  let notices = 0;
  t.mock.method(globalThis.__rumboMailer, "send", async mail => {
    if (mail.text.includes("24 horas")) {
      if (++notices === 1) throw new Error("sin entrega");
      if (notices === 2) await cancel();
    }
    return send(mail);
  });
  assert.equal((await start()).status, 400);
  assert.equal((await start()).status, 400);
  const { recovery, readyAt } = await (await start()).json();
  assert.ok(recovery);
  t.mock.method(Date, "now", () => readyAt);
  assert.equal(await service.recoveryOwner(recovery), id);
  await cancel();
  assert.equal(await db.transaction(tx => service.consumeRecovery(tx, recovery, id)), false);
});

test("vencen el enlace y la autorización; el cuarto pedido queda limitado sin revelar el tope", async t => {
  const { id, email } = await verified("vence");
  const request = async () => assert.deepEqual(await (await post("request", { email })).json(), { ok: true });
  await request();
  const at = Date.now();
  t.mock.method(Date, "now", () => at + 16 * 60000);
  assert.equal((await post("start", { token: token("start") })).status, 400);
  await request();
  await db.transaction(tx => service.cancelRecovery(tx, id));
  await request();
  const { recovery, readyAt } = await (await post("start", { token: token("start") })).json();
  assert.ok(recovery);
  Date.now.mock.mockImplementation(() => readyAt + day);
  assert.equal(await service.recoveryOwner(recovery), null);
  assert.equal(await db.transaction(tx => service.consumeRecovery(tx, recovery, id)), false);
  Date.now.mock.mockImplementation(() => at + 20 * 60000);
  await db.transaction(tx => service.cancelRecovery(tx, id));
  const before = sent.length;
  await request();
  assert.equal(sent.length, before);
});
