import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const usage = `node scripts/evidencia.mjs --evento <slug> --salida <carpeta>
Guarda evidencia de Stellar testnet en evidencia.json, sin sobrescribir.
Save Stellar testnet evidence to evidencia.json without overwriting.\n`;

test("la ayuda y las opciones incompletas no abren la base", () => {
  for (const [args, code] of [[["--help"], 0], [["--evento", "muestra"], 1]]) {
    const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/evidencia.mjs", ...args], { encoding: "utf8" });
    assert.deepEqual({ status, stdout, stderr }, { status: code, stdout: code ? "" : usage, stderr: code ? usage : "" });
  }
});

for (const option of ["evento", "salida"]) {
  test(`rechaza --${option} repetido antes de abrir la base o escribir`, (t) => {
    const { file, output } = fixture(t);
    const before = readFileSync(file);
    const dir = join(file, "..");
    const extra = option === "evento" ? "otro" : join(dir, "otra");
    // Si la validación falla, frenar antes de cargar la configuración o contactar la red.
    const guard = "data:text/javascript,process.chdir=()=>{throw Error('unexpected startup')}";
    const args = ["--import", guard, "scripts/evidencia.mjs", "--evento", "muestra", "--salida", output, `--${option}=${extra}`];
    const { status, stdout, stderr } = spawnSync(process.execPath, args, {
      encoding: "utf8", env: { RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: dir },
    });
    assert.deepEqual(readdirSync(dir), ["rumbo.db"]);
    assert.deepEqual(readFileSync(file), before);
    assert.deepEqual({ status, stdout, stderr }, { status: 1, stdout: "", stderr: usage });
  });
}

const hash = (i) => i.toString(16).padStart(64, "0");
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "rumbo-evidencia-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "rumbo.db");
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE events(id, slug, contract_id, name);
    CREATE TABLE ticket_types(id, event_id, contract_id);
    CREATE TABLE event_contracts(event_id, contract_id);
    INSERT INTO event_contracts VALUES (1,'A'),(1,'B'),(1,'D'),(2,'E');
    CREATE TABLE passes(id, event_id, ticket_type_id, account, status, tx_hash, issue_target);
    CREATE TABLE checkins(event_id, pass_id, tx_hash);
    CREATE TABLE redemptions(event_id, pass_id, benefit_id, duplicate, tx_hash);
    CREATE TABLE pass_benefits(pass_id, benefit_id);
    INSERT INTO events VALUES (1,'muestra','A','privado'),(2,'otro','C','otro');
    INSERT INTO ticket_types VALUES (1,1,NULL),(2,1,'B'),(3,1,'B'),(4,2,'C');
    INSERT INTO passes VALUES ('privado',1,1,'uno','checked_in','${hash(1)}',NULL),
      ('pendiente',1,2,NULL,'pending',NULL,NULL),('otro',2,4,'otro','active','${hash(99)}',NULL);
    INSERT INTO checkins VALUES (1,'privado','${hash(2)}');
    INSERT INTO pass_benefits VALUES ('privado',1);
    INSERT INTO redemptions VALUES (1,'privado',1,0,'${hash(3)}'),(1,'privado',1,1,'${hash(4)}');`);
  for (let i = 5; i <= 15; i++) db.prepare("INSERT INTO passes VALUES (?,1,2,?,'active',?,NULL)").run(`privado${i}`, `cuenta${i}`, hash(i));
  db.close();
  const chain = {
    info: async (id) => id === "D" ? { issued: 0, checked_in: 0 } : ({ price: 12345678901234567890n, issued: id === "A" ? 1 : 11, checked_in: id === "A" ? 1 : 0 }),
    attendees: async (id) => id === "A" ? ["uno"] : [],
    status: async (id, account) => {
      assert.equal(id, account === "uno" ? "A" : "B");
      return { has_pass: true, number: 1, checked_in: id === "A", redeemed: id === "A" ? [1] : [] };
    },
  };
  const transaction = async (h) => ({ hash: h, ledger: 42, successful: h !== hash(4), created_at: "2026-01-01T00:00:00Z", memo: "privado@example.com" });
  return { file, output: join(dir, "salida"), slug: "muestra", chain, transaction };
}

test("muestra: todos los contratos, estados y hashes, sin datos personales ni cambios en la base", async (t) => {
  const { exportEvidence } = await import("../scripts/lib/evidencia.mjs");
  const options = fixture(t);
  const before = readFileSync(options.file);
  await exportEvidence(options);
  const path = join(options.output, "evidencia.json");
  const raw = readFileSync(path, "utf8");
  assert.doesNotMatch(raw, /privado|@|otro|pendiente/);
  const { contracts, totals } = JSON.parse(raw);
  assert.deepEqual(totals, { issued: 12, checkedIn: 1, redeemed: 1 });
  assert.deepEqual(contracts.map(c => c.contractId), ["A", "B", "D"]);
  assert.deepEqual(contracts[2], { contractId: "D", info: { issued: 0, checked_in: 0 }, attendees: [], passes: [] });
  assert.equal(contracts[0].info.price, "12345678901234567890");
  assert.deepEqual(contracts[0].attendees, ["uno"]);
  assert.deepEqual(contracts[0].passes[0].status, await options.chain.status("A", "uno"));
  assert.equal(contracts[1].passes.filter(p => p.status?.has_pass).length, 11);
  assert.equal(contracts[1].passes.filter(p => p.status === null).length, 1);
  const txs = contracts.flatMap(c => c.passes.flatMap(p => p.transactions));
  assert.deepEqual(txs.map(tx => tx.hash).sort(), Array.from({ length: 15 }, (_, i) => hash(i + 1)));
  assert.deepEqual(txs.find(tx => tx.hash === hash(4)), { kind: "redeem", hash: hash(4), ledger: 42, result: "failed", createdAt: "2026-01-01T00:00:00Z" });
  assert.equal(txs.filter(tx => tx.result === "success").length, 14);
  await assert.rejects(exportEvidence(options), { code: "EEXIST" });
  assert.equal(readFileSync(path, "utf8"), raw);
  assert.deepEqual(readFileSync(options.file), before);
});

test("si la red contesta mal un momento, insiste; si la transacción ya no está, lo dice y no guarda nada", async (t) => {
  const { exportEvidence } = await import("../scripts/lib/evidencia.mjs");
  const { final } = await import("../scripts/lib/patience.mjs");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const clock = setInterval(() => t.mock.timers.tick(60_000), 1);
  t.after(() => clearInterval(clock));
  const options = fixture(t);
  const flaky = (work) => {
    let failures = 2;
    return async (...args) => {
      if (failures-- > 0) throw new Error("503");
      return work(...args);
    };
  };
  const notes = [];
  const chain = { ...options.chain, status: flaky(options.chain.status) };
  await exportEvidence({ ...options, chain, transaction: flaky(options.transaction), note: (text) => notes.push(text) });
  assert.equal(notes.length, 4);

  let asked = 0;
  const gone = async () => {
    asked++;
    throw final("ya no está");
  };
  await assert.rejects(exportEvidence({ ...options, output: `${options.output}-2`, transaction: gone }), /ya no está/);
  assert.equal(asked, 1);
  assert.deepEqual(readdirSync(join(options.file, "..")).sort(), ["rumbo.db", "salida"]);
});

test("sin respuesta de Horizon no deja una copia incompleta", async (t) => {
  const { exportEvidence } = await import("../scripts/lib/evidencia.mjs");
  const options = fixture(t);
  await assert.rejects(exportEvidence({ ...options, transaction: async () => ({}) }));
  assert.deepEqual(readdirSync(join(options.file, "..")), ["rumbo.db"]);
});
