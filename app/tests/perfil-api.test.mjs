import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { PUT, DELETE } = await import("../src/app/api/cuenta/perfil/route.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ORGANIZER_COOKIE, sessionIdOf } = await import("../src/server/organizador.ts");
const { readPublic } = await import("../src/server/perfil/service.ts");
const repo = getRepo();
const origin = "https://rumbo.test";
const url = origin + "/api/cuenta/perfil";
const profile = { name: "Sol", community: "", bio: "", passIds: [], eventIds: [] };
globalThis.__rumboPollarPerson = async () => ({ kind: "no_email" });

async function account(token) {
  const owner = await repo.upsertOrganizer({ publicKey: Keypair.random().publicKey(), provider: "pollar", name: "Privado" });
  await repo.createOrganizerSession({ organizerId: owner.id, id: sessionIdOf(token), expiresAt: new Date(Date.now() + 60000).toISOString() });
  return { origin, "x-rumbo-profile": "new", cookie: ORGANIZER_COOKIE + "=" + token, "x-rumbo-account": owner.id };
}

async function call(method, headers, status, body) {
  const response = await (method === "PUT" ? PUT : DELETE)(await pedido(url, { method, headers, body }));
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const json = await response.json();
  if (status !== 200) assert.deepEqual(json, { ok: false });
  return json;
}

test("publicar y apagar solo con la misma cuenta y desde el propio sitio", async () => {
  const a = await account("a-perfil");
  const b = await account("b-perfil");
  const saved = await call("PUT", a, 200, profile);
  assert.match(saved.href, /^\/perfil\/[\w-]+$/);
  assert.deepEqual(saved, { ok: true, href: saved.href });
  const view = () => readPublic(repo, saved.href.split("/").pop());
  const published = await view();
  assert.equal(published.name, "Sol");
  for (const method of ["PUT", "DELETE"]) {
    const body = method === "PUT" ? { ...profile, name: "Otro" } : undefined;
    for (const [changes, status] of [[{ origin: "https://otro.test" }, 403], [{ cookie: "" }, 401],
      [{ cookie: b.cookie }, 403], [{ "x-rumbo-account": "" }, 403]]) {
      await call(method, { ...a, ...changes }, status, body);
      assert.deepEqual(await view(), published);
    }
  }
  await call("PUT", a, 400, { ...profile, name: "x".repeat(100000) });
  await call("PUT", { ...a, "content-type": "text/plain" }, 400, profile);
  assert.deepEqual(await view(), published);
  const withdrawal = await DELETE(await pedido(url, { method: "DELETE", headers: a }));
  assert.equal(withdrawal.status, 200);
  assert.equal(withdrawal.headers.get("cache-control"), "no-store");
  assert.deepEqual(await withdrawal.json(), { ok: true, href: null });
  const generation = withdrawal.headers.get("x-rumbo-profile");
  assert.ok(generation && generation !== "new");
  assert.equal(await view(), null);
  // Otra pestaña seguía editando la versión anterior. Guardar no equivale a volver a publicar.
  await call("PUT", { ...a, "x-rumbo-profile": saved.href }, 400, profile);
  const { readEditor } = await import("../src/server/perfil/service.ts");
  const owner = await repo.getOrganizerById(a["x-rumbo-account"]);
  await call("PUT", a, 400, profile);
  assert.equal((await readEditor(repo, owner)).enabled, false);
  const result = await call("PUT", { ...a, "x-rumbo-profile": generation }, 200, profile);
  assert.notEqual(result.href, saved.href);
  assert.equal(await view(), null);
});
