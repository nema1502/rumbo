import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { Keypair as SolanaKeypair } from "@solana/web3.js";
import { entornoDePrueba, mananaALas9 } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { publishStep, publishEvent, ensureTicketTypeContract, retryPollarNotices } = await import("../src/server/kit/publicar.ts");
const { countEventContracts } = await import("../src/server/kit/contratos-del-evento.ts");
const { chooseGate, getEventGate } = await import("../src/server/presencia/tablas.ts");
const { setSolanaConnection } = await import("../src/server/solana/index.ts");
const repo = getRepo();
const stellar = StrKey.encodeContract(Buffer.alloc(32));
const solana = "2".repeat(44);
const organizerAccount = Keypair.random().publicKey();
let n = 0;
const calls = [];
const fake = {
  async deploy(spec) { calls.push(spec); return stellar; },
  async allow(id) { calls.push(id); return { ok: true }; },
};

beforeEach(() => {
  delete process.env.RUMBO_CHAIN;
  delete process.env.SOLANA_SECRET_KEY;
  calls.length = 0;
  globalThis.__rumboSolanaPass = { async deploy(spec) { calls.push(spec); return String(calls.length + 1).repeat(44); } };
});

async function draft(contractId = null) {
  const event = await repo.createEvent({ slug: `red-${++n}`, name: "Red", startsAt: mananaALas9(), place: "Sucre", organizerName: "Club", organizerAccount, capacity: 20, published: false, contractId });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Entrada", priceUsdc: 0 });
  const staff = await repo.createTicketType({ eventId: event.id, name: "Equipo", priceUsdc: 0, credentialKind: "speaker" });
  return { event, ticket, staff };
}

async function unchanged(event, run, detail) {
  const snapshot = async () => [await repo.getEventById(event.id), await repo.listTicketTypes(event.id), await getEventGate(event.id), await countEventContracts(event.id), [...calls]];
  const before = await snapshot();
  const result = await run();
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(result, { ok: false, reason: "deploy_failed", detail });
}

test("Stellar por defecto aun con Solana disponible: conserva cuenta, formato y aviso", async () => {
  const { event } = await draft();
  assert.equal((await publishStep(repo, event, fake)).ok, true);
  assert.deepEqual(calls, [{ price: 0, capacity: 20, benefits: 64, organizerAccount }, stellar]);
});

test("Solana por evento sin cuenta Stellar ni Pollar; el equipo a demanda sigue la misma red", async () => {
  const { event, ticket, staff } = await draft();
  const step = await publishStep(repo, event, undefined, "solana");
  assert.equal(step.published, true, JSON.stringify(step));
  assert.equal((await repo.getTicketType(ticket.id)).contractId, solana);
  assert.equal(await ensureTicketTypeContract(repo, event, staff), "3".repeat(44));
  assert.deepEqual(calls, Array(2).fill({ price: 0, capacity: 20, benefits: 64, feeBps: 250, organizer: null }));
  await repo.setTicketTypePollarNotice(ticket.id, solana, "failed");
  assert.equal(await retryPollarNotices(repo, event, fake), 0);
  assert.equal(calls.length, 2);
});

test("publicar entero elige Solana y reanudar sin elección conserva un contrato previo", async () => {
  const { event } = await draft();
  assert.deepEqual(await publishEvent(repo, event, undefined, "solana"), { ok: true, deployed: 2 });
  const next = await draft();
  await repo.setTicketTypeContractIfEmpty(next.ticket.id, solana);
  await unchanged(next.event, () => publishStep(repo, next.event, fake, "stellar"), "El evento ya tiene contratos en otra red.");
  assert.deepEqual(await publishEvent(repo, next.event), { ok: true, deployed: 1 });
  assert.equal((await repo.getTicketType(next.staff.id)).contractId, "4".repeat(44));
});

test("el contrato del evento fija la red y mezclar contratos impide publicar", async () => {
  const { event, ticket } = await draft(stellar);
  await unchanged(event, () => publishEvent(repo, event, fake, "solana"), "El evento ya tiene contratos en otra red.");
  await repo.setTicketTypeContractIfEmpty(ticket.id, solana);
  await unchanged(event, () => publishStep(repo, event, fake), "El evento tiene contratos de distintas redes.");
});

test("una puerta de dos firmas impide elegir Solana antes de crear la puerta", async () => {
  const { event } = await draft();
  await chooseGate(event.id);
  await unchanged(event, () => publishStep(repo, event, fake, "solana"), "La puerta de dos firmas requiere Stellar.");
});

test("sin configuración no se despliega; una llave válida no sustituye la verificación de génesis", async () => {
  const { event } = await draft();
  delete globalThis.__rumboSolanaPass;
  await unchanged(event, () => publishEvent(repo, event, fake, "solana"), "Solana no está configurada en este servidor.");
  const { solanaConfigured } = await import("../src/server/red-evento.ts");
  process.env.SOLANA_SECRET_KEY = "[]";
  assert.equal(solanaConfigured(), false);
  process.env.SOLANA_SECRET_KEY = JSON.stringify([...SolanaKeypair.generate().secretKey]);
  setSolanaConnection({ async getGenesisHash() { return "otra-red"; } });
  assert.equal(solanaConfigured(), true);
  await unchanged(event, () => publishEvent(repo, event, undefined, "solana"), "Solana: el bloque génesis del RPC no corresponde a devnet ni a testnet. Revisá SOLANA_RPC_URL.");
});

test("el despliegue exclusivo de Solana conserva su red por defecto", async () => {
  process.env.RUMBO_CHAIN = "solana";
  const { event } = await draft();
  assert.deepEqual(await publishEvent(repo, event), { ok: true, deployed: 2 });
  assert.equal(calls[0].organizer, null);
});
