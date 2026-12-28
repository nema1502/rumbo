import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { myCredentials } = await import("../src/server/cuenta.ts");
const { claimAccountGrants } = await import("../src/server/coorganizar.ts");

test("una cuenta local sin correo verificado no consulta billeteras ni busca pases por su identificador", async (t) => {
  const account = { id: "local", provider: "passkey", publicKey: "passkey:local", name: "Ana" };
  let calls = 0;
  globalThis.__rumboPollarPerson = async () => { calls++; return { kind: "unknown" }; };
  t.after(() => { delete globalThis.__rumboPollarPerson; });
  const repo = { listPassesOf: async () => { calls++; return []; } };
  const result = await myCredentials(repo, account);
  assert.equal(calls, 0);
  assert.deepEqual(result, { person: { kind: "no_email" }, credentials: [] });
  assert.equal(await claimAccountGrants(account), 0);
});

test("una cuenta anterior conserva la búsqueda por billetera y correo probado", async (t) => {
  const { Keypair } = await import("@stellar/stellar-sdk");
  const publicKey = Keypair.random().publicKey();
  const person = { kind: "confirmed", email: "ana@example.org", name: "Ana", solanaAddress: null };
  globalThis.__rumboPollarPerson = async (key) => { assert.equal(key, publicKey); return person; };
  t.after(() => { delete globalThis.__rumboPollarPerson; });
  const owners = [];
  const repo = {
    getPersonByEmail: async (email) => { assert.equal(email, person.email); return { id: "original" }; },
    listPassesOf: async (owner) => { owners.push(owner); return []; },
  };
  assert.deepEqual(await myCredentials(repo, { id: "old", provider: "pollar", publicKey }), { person, credentials: [] });
  assert.deepEqual(owners, [{ personId: "original", account: publicKey }]);
});
