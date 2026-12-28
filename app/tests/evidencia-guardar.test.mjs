import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { entornoDePrueba, eventoDePrueba, MOTOR, paseDePrueba } from "./lib/entorno.mjs";

const usage = `node scripts/evidencia-guardar.mjs --evento <slug> --archivo <evidencia.json> [--reinicio-confirmado <UTC>]
Guarda recibos locales. Indicá la fecha UTC solo tras confirmar el reinicio de la red de prueba.
Save local receipts. Supply the UTC timestamp only after confirming the test network reset.\n`;

test("la ayuda y las opciones inválidas no abren la base", () => {
  const guard = "data:text/javascript,process.chdir=()=>{throw Error('unexpected startup')}";
  for (const [args, code] of [[["--help"], 0], [["--evento", "muestra"], 1], [["--evento", "a", "--evento", "b", "--archivo", "x"], 1]]) {
    const { status, stdout, stderr } = spawnSync(process.execPath, ["--import", guard, "scripts/evidencia-guardar.mjs", ...args], { encoding: "utf8", env: {} });
    assert.deepEqual({ status, stdout, stderr }, { status: code, stdout: code ? "" : usage, stderr: code ? usage : "" });
  }
});

test("la fecha confirmada no se puede cambiar ni borrar al volver a importar", { skip: MOTOR === "postgres" }, async t => {
  const dir = entornoDePrueba();
  // El proceso de la CLI abre la misma base aislada que la prueba, nunca a la vez.
  const env = { RUMBO_REPO: MOTOR, RUMBO_DATA_DIR: dir, STELLAR_NETWORK: "testnet" };
  if (MOTOR === "pglite") {
    env.RUMBO_PGLITE_DIR = process.env.RUMBO_PGLITE_DIR = join(dir, "pg");
    env.RUMBO_DATA_KEY = process.env.RUMBO_DATA_KEY;
  }
  const { closeDb } = await import("../src/server/base/index.ts");
  t.after(closeDb);
  const { getRepo } = await import("../src/server/repo.ts");
  const { saveEvidence, archivedReceipt } = await import("../src/server/evidencia.ts");
  const repo = getRepo();
  const data = await eventoDePrueba(repo);
  const { id, slug } = data.event;
  const { pass } = await paseDePrueba(repo, data);
  const hash = "ab".repeat(32);
  await repo.updatePass(pass.id, { txHash: hash });
  const receipt = { ledger: 42, result: "success", createdAt: "2024-01-01T10:00:00Z" };
  const transactions = [{ ...receipt, kind: "issue", hash }];
  const evidence = { network: "stellar-testnet", contracts: [{ passes: [{ transactions }] }] };
  const file = join(dir, "evidencia.json");
  const reset = "2024-02-01T00:00:00Z";
  const conflict = "2024-03-01T00:00:00Z";
  assert.equal(await saveEvidence(slug, evidence, reset), 1);
  // El recibo nuevo se procesa antes del conflicto: también tiene que revertirse.
  const second = await paseDePrueba(repo, data);
  const next = { ...receipt, kind: "issue", hash: "cd".repeat(32), ledger: 43 };
  await repo.updatePass(second.pass.id, { txHash: next.hash });
  transactions.unshift(next);
  writeFileSync(file, JSON.stringify(evidence));
  await closeDb();
  const args = ["scripts/evidencia-guardar.mjs", "--evento", slug, "--archivo", file, "--reinicio-confirmado", conflict];
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: "utf8", env });
  assert.deepEqual({ status, stdout, stderr }, {
    status: 1, stdout: "", stderr: "Revisá la base, el evento, el archivo y la fecha. / Check the database, event, file and timestamp.\n",
  });
  assert.deepEqual(await archivedReceipt(id), receipt);
  assert.equal(await saveEvidence(slug, evidence), 2);
  assert.deepEqual(await archivedReceipt(id), receipt);
  await assert.rejects(saveEvidence(slug, evidence, conflict), /conflict/);
  assert.deepEqual(await archivedReceipt(id), receipt);
  assert.equal(await saveEvidence(slug, evidence, reset), 2);
  assert.deepEqual(await archivedReceipt(id), { ...receipt, ledger: 43 });
});
