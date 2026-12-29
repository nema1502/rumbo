import { extendBadgeTtl } from "../src/server/insignia/contrato.ts";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { Address, Networks, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { main } from "../scripts/extender-ttl.mjs";

const a = StrKey.encodeContract(Buffer.alloc(32, 1));
const b = StrKey.encodeContract(Buffer.alloc(32, 2));
const holder = (i) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, i));
const pass = (i) => ({ account: holder(i), ticketTypeId: "free", status: "active" });
const threshold = 30 * 17_280;
const execute = ["--execute"];

async function run({ args = execute, passes = [], types = [], badges = null, ttl = () => threshold, fail = false, count, network = Networks.TESTNET } = {}) {
  const sent = [], reads = [], output = [];
  let closed = false;
  const repo = {
    listEvents: async () => [{ id: "draft", published: false }, { id: "show", slug: "show", published: true, contractId: a }],
    listPasses: async (id) => { assert.equal(id, "show"); return passes; },
    listTicketTypes: async () => [{ id: "free", contractId: null }, ...types],
  };
  const rpc = {
    getNetwork: async () => ({ passphrase: network }),
    async getLedgerEntries(...keys) {
      assert.ok(keys.length <= 25);
      const entries = [];
      for (const original of keys.reverse()) {
        const key = xdr.LedgerKey.fromXdr(original.toXdr());
        const code = key.type === "contractCode";
        const instance = !code && key.value.key.type === "scvLedgerKeyContractInstance";
        const id = code ? null : Address.fromScAddress(key.value.contract).toString();
        const [kind, account] = code ? ["code"] : instance ? ["instance"] : scValToNative(key.value.key);
        const badgeCode = code && badges && key.value.hash.value[0] === 4;
        if (code) assert.deepEqual(Buffer.from(key.value.hash.value), Buffer.alloc(32, badgeCode ? 4 : 3));
        else {
          assert.equal(key.value.durability, xdr.ContractDataDurability.persistent);
          if (!instance) assert.equal(key.value.key.value[0].type, "scvSymbol");
          if (kind === "Badge") assert.equal(key.value.key.value[1].type, "scvU32");
        }
        reads.push([id, kind, account]);
        const remaining = ttl(kind, account, badgeCode ? b : id);
        if (remaining === null) continue;
        const executable = xdr.ContractExecutable.contractExecutableWasm(new xdr.Hash(Buffer.alloc(32, badges && id === b ? 4 : 3)));
        const val = { type: "contractData", value: { val: { type: "scvContractInstance", value: { executable } } } };
        entries.push({ key, liveUntilLedgerSeq: 100 + remaining, val });
      }
      return { latestLedger: 100, entries };
    },
  };
  async function extendTtl(id, accounts) {
    sent.push([id, accounts]);
    if (fail) throw Error("secret");
    return { hash: "tx", extended: accounts.length };
  }
  const log = (s) => output.push(s);
  async function invoke(id, method, args) {
    assert.equal(method, "extend_ttl");
    assert.equal(args.length, 1);
    assert.equal(args[0].type, "scvVec");
    for (const value of args[0].value) assert.equal(value.type, "scvU32");
    const tokens = scValToNative(args[0]);
    sent.push([id, tokens]);
    if (fail) throw Error("secret");
    return { hash: "tx", returnValue: count ?? tokens.length };
  }
  const db = new DatabaseSync(":memory:");
  if (badges) {
    db.exec("CREATE TABLE badge_contracts(contract_id TEXT PRIMARY KEY); CREATE TABLE badges(contract_id TEXT, number INTEGER, burned_at TEXT)");
    for (const { contract_id, number, burned_at } of badges) {
      db.prepare("INSERT OR IGNORE INTO badge_contracts VALUES (?)").run(contract_id);
      if (number !== null) db.prepare("INSERT INTO badges VALUES (?, ?, ?)").run(contract_id, number, burned_at ?? null);
    }
  }
  const open = () => ({
    repo, rpc, extendTtl, extendBadgeTtl: (id, numbers) => extendBadgeTtl(id, numbers, invoke), badgesReady: async () => badges !== null,
    getDb: () => ({ all: (sql) => db.prepare(sql).all() }),
    close: () => { db.close(); closed = true; },
  });
  const status = await main(args, { open, stdout: log, stderr: log });
  assert.ok(closed);
  assert.doesNotMatch(output.join(""), /secret/);
  return { sent, reads, status, output: output.join("") };
}

test("el adaptador anterior, solo de pases, no necesita tablas de insignias", async () => {
  for (const args of [[], execute]) {
    const out = [], err = [];
    const status = await main(args, {
      open: () => ({
        repo: { listEvents: async () => [] },
        rpc: { getNetwork: async () => ({ passphrase: Networks.TESTNET }) },
        extendTtl: assert.fail, close() {},
      }),
      stdout: (s) => out.push(JSON.parse(s)), stderr: (s) => err.push(s),
    });
    assert.equal(status, 0);
    assert.deepEqual(err, []);
    assert.deepEqual(out.map((r) => [r.execute, r.contracts, r.issues]), [[args === execute, [], []]]);
  }
});

test("sin argumentos solo informa; no abre nada con ayuda o argumentos inválidos", async () => {
  for (const [arg, code] of [["--help", 0], ["--send", 2]]) {
    assert.equal(await main([arg], { open: assert.fail, stdout() {}, stderr() {} }), code);
  }
  const result = await run({ args: [], ttl: () => 1 });
  assert.equal(result.status, 0);
  assert.deepEqual(result.sent, []);
  assert.match(result.output, /"batches":1/);
});

test("solo pases vigentes próximos a vencer, por contrato y sin depender del orden del RPC", async () => {
  const passes = [pass(1), pass(1), pass(2), { ...pass(3), status: "pending" }, { ...pass(4), revokedAt: "today" },
    { ...pass(5), status: "checked_in", ticketTypeId: "vip" }];
  const result = await run({ passes, types: [{ id: "vip", contractId: b }], ttl: (kind, account) => kind === "Pass" && account !== holder(2) ? threshold - 1 : threshold });
  assert.equal(result.status, 0);
  assert.deepEqual(result.sent, [[a, [holder(1)]], [b, [holder(5)]]]);
  assert.equal(result.reads.filter(([, k]) => k === "Pass").length, 3);
});

test("sin pases: solo si vence la instancia, la lista o el código compartido (una vez)", async () => {
  assert.deepEqual((await run()).sent, []);
  for (const target of ["instance", "Attendees", "code"]) {
    const result = await run({ types: [{ id: "vip", contractId: b }], ttl: (kind) => kind === target ? 50 : threshold });
    assert.deepEqual(result.sent, target === "code" ? [[a, []]] : [[a, []], [b, []]]);
  }
});

test("tandas acotadas, sin tanda vacía extra; falla de envío detiene el recorrido", async () => {
  const options = { passes: Array.from({ length: 51 }, (_, i) => pass(i)), ttl: () => 1 };
  const result = await run(options);
  assert.deepEqual(result.sent.map(([, list]) => list.length), [25, 25, 1]);
  const failed = await run({ ...options, fail: true });
  assert.equal(failed.status, 2);
  assert.equal(failed.sent.length, 1);
  assert.match(failed.output, /extend_ttl/);
});

test("no paga por datos faltantes o archivados; la lista es opcional", async () => {
  const result = await run({ passes: [pass(1), pass(2)], ttl: (kind, account) => kind === "Pass" && account === holder(1) ? -1 : kind === "instance" || kind === "code" ? threshold : null });
  assert.equal(result.status, 1);
  assert.match(result.output, /archived/);
  assert.match(result.output, /missing/);
  assert.deepEqual(result.sent, []);
  for (const target of ["instance", "Attendees", "code"]) {
    const blocked = await run({ ttl: (kind) => kind === target ? -1 : 1 });
    assert.equal(blocked.status, 1);
    assert.deepEqual(blocked.sent, []);
  }
  assert.equal((await run({ ttl: (kind) => kind === "Attendees" ? null : threshold })).status, 0);
});

test("faltan claves obligatorias o el RPC se corta al consultar pases", async () => {
  for (const target of ["instance", "code"]) {
    const result = await run({ ttl: (kind) => kind === target ? null : 10 });
    assert.equal(result.status, 1);
    assert.deepEqual(result.sent, []);
    assert.match(result.output, /missing/);
  }
  const result = await run({ passes: [pass(1)], ttl(kind) {
    if (kind === "Pass") throw Error("secret");
    return 1;
  } });
  assert.equal(result.status, 2);
  assert.deepEqual(result.sent, []);
});

test("red equivocada o TTL inválido: no envía", async () => {
  for (const opts of [{ network: Networks.PUBLIC, ttl: () => 1 }, { ttl: () => NaN }]) {
    const result = await run(opts);
    assert.notEqual(result.status, 0);
    assert.deepEqual(result.sent, []);
  }
});

const badge = (number) => ({ contract_id: b, number });
const dueBadge = (kind) => kind === "Badge" ? 1 : threshold;

test("insignias: incluye las borradas, deduplica por número y manda Vec<u32> de hasta 25", async () => {
  const numbers = Array.from({ length: 51 }, (_, i) => i + 1);
  const badges = [...numbers.map(badge), badge(1), { ...badge(0xffffffff), burned_at: "today" }];
  const result = await run({ badges, ttl: dueBadge });
  assert.equal(result.status, 0);
  assert.deepEqual(result.sent, [[b, numbers.slice(0, 25)], [b, numbers.slice(25, 50)], [b, [51, 0xffffffff]]]);
  assert.equal(result.reads.filter(([, k]) => k === "Badge").length, 52);
  assert.ok(!result.reads.some(([id, k]) => id === b && k === "Attendees"));
  const dry = await run({ args: [], badges, ttl: dueBadge });
  assert.deepEqual(dry.sent, []);
  assert.equal(JSON.parse(dry.output).contracts.at(-1).tokensDue, 52);
});

test("colección sin insignias: renueva instancia o WASM con un vector vacío", async () => {
  for (const target of ["instance", "code"]) {
    const result = await run({ badges: [badge(null)], ttl: (kind, _, id) => id === b && kind === target ? 1 : threshold });
    assert.equal(result.status, 0);
    assert.deepEqual(result.sent, [[b, []]]);
  }
});

test("insignias: avisa de registros inválidos, archivados o ausentes y solo paga por los vigentes próximos", async () => {
  const badges = [0, -1, 1.5, 2 ** 32, 1, 2, 3, 4].map(badge);
  badges.push({ contract_id: "invalid", number: 1 });
  const result = await run({ badges, ttl: (kind, n) => kind === "Badge" ? [null, -1, null, threshold, 1][n] : threshold });
  assert.equal(result.status, 1);
  assert.deepEqual(result.sent, [[b, [4]]]);
  assert.equal(result.reads.filter(([, k]) => k === "Badge").length, 4);
  for (const issue of ["archived", "missing", "invalid-contract", "invalid-token"]) assert.ok(result.output.includes(issue));
});

test("insignias: conteo inesperado, fallo de envío o red incorrecta", async () => {
  const options = { badges: [badge(1)], ttl: dueBadge };
  const wrong = await run({ ...options, count: 0 });
  assert.equal(wrong.status, 1);
  assert.match(wrong.output, /unexpected-count/);
  const failed = await run({ ...options, fail: true });
  assert.equal(failed.status, 2);
  assert.match(failed.output, /extend_ttl/);
  const other = await run({ ...options, network: Networks.PUBLIC });
  assert.equal(other.status, 2);
  assert.deepEqual(other.sent, []);
});
