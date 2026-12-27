// La página pública de un pozo, sin red: qué se lee del contrato, a quién se le cree y qué se contesta como si no
// existiera. La red es de mentira; los números son los de la corrida de pnpm presence.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { CIRCLE_USDC, GATE_WASM, POOL_WASM, PUBLISHED_POOL, poolNetwork, readPool } = await import("../src/server/pozo.ts");
const { pozo } = await import("../src/i18n/pozo.ts");

const contract = (n) => StrKey.encodeContract(Buffer.alloc(32, n));
const account = (n) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const POOL = contract(1);
const GATE = contract(2);
const UNIT = 10_000_000n;

let red;
beforeEach(() => {
  red = {
    hash: POOL_WASM,
    config: { asset: CIRCLE_USDC, gate_wasm: Buffer.from(GATE_WASM, "hex"), operator: account(9) },
    pool: {
      sponsor: account(3),
      organizer: account(4),
      gate: GATE,
      station: 1,
      per_person: 5n * UNIT,
      max_people: 10,
      advance: 10n * UNIT,
      closes_at: 1_798_350_000n,
      people: 0,
      released: 10n * UNIT,
      refunded: 0n,
      closed: false,
    },
    count: 3,
    pedidos: 0,
  };
});
poolNetwork.wasmHash = async () => {
  red.pedidos += 1;
  return red.hash;
};
poolNetwork.read = async (id, method, args = []) => {
  red.pedidos += 1;
  if (method === "station") return id === GATE ? { admin: account(3), count: red.count } : null;
  if (method === "pool") return args[0].value === 1 ? red.pool : null;
  return red.config;
};

test("abierto: la gente se lee de la puerta, y se ve lo ganado que todavía nadie cobró", async () => {
  const pool = await readPool(POOL, "1");
  assert.deepEqual([pool.people, pool.deposited, pool.released, pool.pending, pool.refund, pool.closed], [3, 50, 10, 5, 35, false]);
  assert.equal(pool.countedBy, "sponsor");
  assert.equal(pool.circle, true);
  assert.equal(pool.closesAt, "2026-12-27T05:40:00.000Z");
});

test("sin gente, el anticipo no vuelve; con más gente que el máximo, se paga el máximo", async () => {
  red.count = 0;
  let pool = await readPool(POOL, "1");
  assert.deepEqual([pool.pending, pool.refund], [0, 40]);
  red.count = 25;
  pool = await readPool(POOL, "1");
  assert.deepEqual([pool.people, pool.pending, pool.refund], [10, 40, 0]);
});

test("cerrado: valen los números del pozo, aunque la puerta diga otra cosa", async () => {
  Object.assign(red.pool, { people: 3, released: 15n * UNIT, refunded: 35n * UNIT, closed: true });
  red.count = 8;
  const pool = await readPool(POOL, "1");
  assert.deepEqual([pool.people, pool.released, pool.pending, pool.refund, pool.closed], [3, 15, 0, 35, true]);
});

test("si cuenta la puerta, se dice que se le cree a quien cobra", async () => {
  red.pool.station = 0;
  assert.equal((await readPool(POOL, "1")).countedBy, "organizer");
  assert.match(pozo.es["pozo.cuenta.organizer"], /se le cree a quien cobra/);
  assert.match(pozo.en["pozo.cuenta.organizer"], /believes whoever gets paid/);
});

test("un activo que se llama USDC y no es el de Circle se avisa", async () => {
  red.config.asset = contract(7);
  assert.equal((await readPool(POOL, "1")).circle, false);
});

test("el mismo código en otra dirección se avisa: no prueba con qué empezó", async () => {
  assert.equal((await readPool(POOL, "1")).published, false);
  assert.equal((await readPool(PUBLISHED_POOL, "1")).published, true);
  const { wasm, pool } = JSON.parse(readFileSync(new URL("../../contracts/deploy/presence.testnet.json", import.meta.url), "utf8"));
  assert.deepEqual([pool.contract, wasm.pool.hash, wasm.gate.hash], [PUBLISHED_POOL, POOL_WASM, GATE_WASM]);
});

test("un contrato con otro código, o un pozo que acepta otra puerta, es como si no existiera", async () => {
  red.hash = "00".repeat(32);
  assert.equal(await readPool(POOL, "1"), null);
  assert.equal(red.pedidos, 1, "a un contrato ajeno no se le pregunta nada");
  red.hash = POOL_WASM;
  red.config.gate_wasm = Buffer.alloc(32);
  assert.equal(await readPool(POOL, "1"), null);
});

test("un pozo que no existe, una dirección mal escrita y la edición de Solana contestan lo mismo", async () => {
  assert.equal(await readPool(POOL, "2"), null);
  red.pedidos = 0;
  for (const [id, number] of [["hola", "1"], [account(1), "1"], [POOL, "0"], [POOL, "-1"], [POOL, "1.5"], [POOL, "9999999999"], [POOL, "1e3"]]) assert.equal(await readPool(id, number), null);
  process.env.RUMBO_CHAIN = "solana";
  try {
    assert.equal(await readPool(POOL, "1"), null);
  } finally {
    delete process.env.RUMBO_CHAIN;
  }
  assert.equal(red.pedidos, 0, "nada de eso llega a la red");
});

test("si la red no contesta no se dice que el pozo no existe", async () => {
  red.pool = Promise.reject(new Error("sin conexión"));
  await assert.rejects(readPool(POOL, "1"), /sin conexión/);
});

test("los códigos que se aceptan son los que están guardados en el repositorio", () => {
  const hash = (name) => createHash("sha256").update(readFileSync(new URL(`../../contracts/wasm/rumbo_${name}.wasm`, import.meta.url))).digest("hex");
  assert.equal(hash("pool"), POOL_WASM);
  assert.equal(hash("gate"), GATE_WASM);
});
