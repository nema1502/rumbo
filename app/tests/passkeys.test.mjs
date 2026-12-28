import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";
import { llave } from "./lib/passkey.mjs";

entornoDePrueba();
const origin = "https://rumbo.test";
process.env.RUMBO_PASSKEY_ORIGIN = origin;
const { POST: options } = await import("../src/app/api/passkeys/options/route.ts");
const { POST: finish } = await import("../src/app/api/passkeys/finish/route.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { ORGANIZER_COOKIE, resolveOrganizerSession, sessionIdOf } = await import("../src/server/organizador.ts");
const repo = getRepo();
const db = getDb();
const session = (res) => resolveOrganizerSession(repo, res.cookies.get(ORGANIZER_COOKIE)?.value);
const send = async (route, body, cookie = "", headers = {}) => route(await pedido(origin, { body, headers: { origin, cookie, ...headers } }));

async function begin(action, cookie = "", extra = {}) {
  const res = await send(options, { action, ...extra }, cookie);
  assert.equal(res.status, 200);
  const browser = res.cookies.getAll().map(({ name, value }) => `${name}=${value}`).join("; ");
  const { options: opts } = await res.json();
  return { opts, end: (response, fields = {}) => send(finish, { action, response, ...extra, ...fields }, `${browser}; ${cookie}`) };
}

test("apagado, origen no canónico, CSRF y Host ajeno", async () => {
  for (const value of ["", "https://rumbo.test/", "http://rumbo.test", "https://user@rumbo.test", "mal"]) {
    process.env.RUMBO_PASSKEY_ORIGIN = value;
    assert.equal((await send(options, { action: "login" })).status, 503);
  }
  process.env.RUMBO_PASSKEY_ORIGIN = origin;
  assert.equal((await send(options, { action: "login" }, "", { origin: "https://otro.test" })).status, 403);
  const res = await send(options, { action: "login" }, "", { host: "otro.test" });
  assert.equal((await res.json()).options.rpId, "rumbo.test");
});

test("alta, sesión de la misma cuenta, desafío ligado al navegador y de un uso, UV y contador", async () => {
  const key = llave();
  const alta = await begin("signup");
  assert.equal(alta.opts.authenticatorSelection.residentKey, "required");
  assert.equal(alta.opts.authenticatorSelection.userVerification, "required");
  const response = key(alta.opts);
  assert.equal((await send(finish, { action: "signup", response })).status, 401);
  const created = await alta.end(response);
  assert.equal(created.status, 200);
  const { organizer } = await session(created);
  assert.equal(organizer.provider, "passkey");
  assert.match(organizer.publicKey, /^passkey:/);
  assert.equal((await alta.end(response)).status, 401);
  const login = await begin("login");
  const both = await Promise.all([1, 2].map(() => login.end(key(login.opts, { counter: 1 }))));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 401]);
  assert.equal((await session(both.find((r) => r.ok))).organizer.id, organizer.id);
  for (const change of [{ counter: 1 }, { uv: false }, { crossOrigin: true }, { origin: "https://otro.test" }, { rp: "otro.test" }, { userHandle: "otro" }]) {
    const attempt = await begin("login");
    assert.equal((await attempt.end(key(attempt.opts, { counter: 2, ...change }))).status, 401);
    assert.equal((await attempt.end(key(attempt.opts, { counter: 2 }))).status, 401);
  }
});

test("vincular conserva la cuenta, requiere sesión reciente y revoca las anteriores", async () => {
  const { Keypair } = await import("@stellar/stellar-sdk");
  const { issueChallenge, sep53Digest } = await import("../src/server/cuenta-propia.ts");
  const { loginOrganizer } = await import("../src/server/organizador.ts");
  const pair = Keypair.random();
  const publicKey = pair.publicKey();
  async function legacy(name) {
    const { challengeId, message } = await issueChallenge(repo, publicKey, "es");
    const signature = Buffer.from(pair.sign(sep53Digest(message))).toString("base64");
    return loginOrganizer(repo, { provider: "pollar", publicKey, challengeId, signature }, name);
  }
  const { organizer, token } = await legacy("Ana");
  const cookie = `${ORGANIZER_COOKIE}=${token}`;
  const id = sessionIdOf(token);
  const link = await begin("link", cookie);
  await db.run("UPDATE organizer_sessions SET created_at = ? WHERE id = ?", [new Date(0).toISOString(), id]);
  assert.equal((await link.end(llave()(link.opts))).status, 401);
  await db.run("UPDATE organizer_sessions SET created_at = ? WHERE id = ?", [new Date().toISOString(), id]);
  const fresh = await begin("link", cookie);
  const linked = await fresh.end(llave()(fresh.opts));
  assert.equal((await session(linked)).organizer.id, organizer.id);
  assert.equal(await repo.getOrganizerSession(id), null);
  assert.equal((await legacy("Otro")).ok, false);
  assert.equal((await repo.getOrganizerById(organizer.id)).name, "Ana");
  assert.equal((await send(options, { action: "link" }, `${ORGANIZER_COOKIE}=${linked.cookies.get(ORGANIZER_COOKIE).value}`)).status, 401);
});

test("no cambiar de propósito, reusar una llave ni aceptar un desafío vencido", async () => {
  const key = llave();
  const first = await begin("signup");
  assert.equal((await first.end(key(first.opts), { action: "login" })).status, 401);
  const expired = await begin("signup");
  await db.run("UPDATE passkey_challenges SET expires_at = 0 WHERE challenge = ?", [expired.opts.challenge]);
  assert.equal((await expired.end(key(expired.opts))).status, 401);
  const valid = await begin("signup");
  assert.equal((await valid.end(key(valid.opts))).status, 200);
  const dup = await begin("signup");
  assert.equal((await dup.end(key(dup.opts))).status, 401);
});

test("recuperación: cancelación después de options, carrera con ingreso y revocación de llave y sesiones", async () => {
  const recovery = await import("../src/server/recovery/service.ts");
  const sent = [];
  const mailer = globalThis.__rumboMailer = { kind: "resend", async send(mail) {
    sent.push(mail.text);
    return { outcome: "sent", id: "prueba" };
  } };
  const email = "llave@example.org";
  const old = llave();
  const fresh = llave();
  const alta = await begin("signup");
  const created = await alta.end(old(alta.opts));
  const access = await session(created);
  assert.ok(await recovery.sendConfirmation(mailer, origin, access.session, email));
  const { POST: confirm } = await import("../src/app/api/recovery/confirm/route.ts");
  const cookie = `${ORGANIZER_COOKIE}=${created.cookies.get(ORGANIZER_COOKIE).value}`;
  assert.equal((await send(confirm, { token: sent.at(-1).split("#confirm=")[1] }, cookie)).status, 200);
  async function prepare() {
    await recovery.requestRecovery(mailer, origin, email);
    const { recovery: capability } = await recovery.startRecovery(mailer, sent.at(-1).split("#start=")[1]);
    assert.equal((await send(options, { action: "replace", recovery: capability })).status, 401);
    await db.run("UPDATE recovery_accounts SET ready_at = ? WHERE organizer_id = ?", [Date.now() - 1, access.organizer.id]);
    return begin("replace", "", { recovery: capability });
  }
  const second = llave();
  const signup = await begin("signup");
  const other = await session(await signup.end(second(signup.opts)));
  const inactive = await begin("cancel");
  assert.equal((await inactive.end(second(inactive.opts))).status, 401);
  const abandoned = await prepare();
  const another = "segunda@example.org";
  assert.ok(await recovery.sendConfirmation(mailer, origin, other.session, another));
  assert.ok(await recovery.confirmEmail(sent.at(-1).split("#confirm=")[1], other.session.id));
  await recovery.requestRecovery(mailer, origin, another);
  const otherLink = sent.at(-1).split("#start=")[1];
  const wrong = await begin("cancel", cookie);
  assert.equal((await wrong.end(second(wrong.opts))).status, 401);
  assert.ok(await recovery.startRecovery(mailer, otherLink));
  const right = await begin("cancel", cookie);
  assert.equal((await right.end(old(right.opts))).status, 200);
  assert.equal((await abandoned.end(fresh(abandoned.opts))).status, 401);
  const unsigned = await prepare();
  const cancel = await begin("cancel");
  const cancelled = await cancel.end(old(cancel.opts));
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.cookies.get(ORGANIZER_COOKIE), undefined);
  assert.equal((await unsigned.end(fresh(unsigned.opts))).status, 401);
  assert.ok(await session(created));
  const replace = await prepare();
  const login = await begin("login");
  const [replaced, raced] = await Promise.all([replace.end(fresh(replace.opts)), login.end(old(login.opts))]);
  assert.equal((await session(replaced)).organizer.id, access.organizer.id);
  assert.match(sent.at(-1), /Cambió tu llave/);
  assert.equal(await session(created), null);
  assert.equal(await session(raced), null);
  const after = await begin("login");
  assert.equal((await after.end(old(after.opts))).status, 401);
  const current = await begin("login");
  assert.equal((await session(await current.end(fresh(current.opts)))).organizer.id, access.organizer.id);
});
