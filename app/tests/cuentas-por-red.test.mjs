import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
delete process.env.RUMBO_CHAIN;
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "prueba";
process.env.STELLAR_SPARE_ACCOUNTS = "40";

const { getAccountProvider, pollarEnabled, SignsOnDevice } = await import("../src/server/accounts.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const repo = getRepo();

test("la misma persona usa Pollar en Stellar y firma en Solana sin tocar repuestos ni fondear", async (t) => {
  const { id } = await repo.upsertPerson({ name: "Prueba", email: "red@example.com" });
  const propia = Keypair.random().publicKey();
  const links = t.mock.method(repo, "getWalletLink", async () => ({ publicKey: propia }));
  const transacciones = t.mock.method(getDb(), "transaction");
  const stellar = getAccountProvider(repo, "stellar");
  const solana = getAccountProvider(repo, "solana");
  assert.equal(stellar.kind, "pollar");
  assert.equal(solana.kind, "dev");
  assert.equal(await stellar.getOrCreateForPerson(id), propia);
  assert.equal(await solana.getForPerson(id), null);
  const cuenta = await solana.getOrCreateForPerson(id, 10);
  assert.notEqual(cuenta, propia);
  assert.equal(await solana.getForPerson(id), cuenta);
  assert.equal(links.mock.callCount(), 1);
  assert.equal(transacciones.mock.callCount(), 0, "no intentó tomar una cuenta de repuesto");
  assert.equal((await repo.getDevAccount(id)).funded, false);
  await assert.rejects(stellar.authSigner(id), SignsOnDevice);
  const firma = await solana.authSigner(id);
  assert.equal(firma.address, cuenta);
  assert.equal(Keypair.fromRawEd25519Seed(Buffer.from(firma.secretSeed)).publicKey(), cuenta);
  await assert.rejects(solana.signAndSubmit(id, null), { message: "En Solana no se mandan transacciones de Stellar: la capa de Solana firma y manda (src/server/solana)." });
  assert.equal(getAccountProvider(repo, "stellar"), stellar);
  assert.equal(getAccountProvider(repo, "solana"), solana);
});

test("sin red explícita se respeta RUMBO_CHAIN; la elección del evento tiene prioridad", (t) => {
  assert.equal(pollarEnabled(), true);
  assert.equal(pollarEnabled("solana"), false);
  assert.equal(getAccountProvider(repo), getAccountProvider(repo, "stellar"));
  process.env.RUMBO_CHAIN = "solana";
  t.after(() => { delete process.env.RUMBO_CHAIN; });
  assert.equal(pollarEnabled(), false);
  assert.equal(pollarEnabled("stellar"), true);
  assert.equal(getAccountProvider(repo), getAccountProvider(repo, "solana"));
});

test("el proveedor inyectado sigue teniendo prioridad en las dos redes", (t) => {
  const prueba = { kind: "dev" };
  globalThis.__rumboAccounts = prueba;
  t.after(() => { delete globalThis.__rumboAccounts; });
  for (const red of [undefined, "stellar", "solana"]) assert.equal(getAccountProvider(repo, red), prueba);
});
