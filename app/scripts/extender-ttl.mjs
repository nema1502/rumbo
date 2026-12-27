import { pathToFileURL } from "node:url";
import { Contract, Networks, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";

const HELP = `Uso: node scripts/extender-ttl.mjs [--execute | --help]
Stellar Testnet: revisa los contratos publicados y sus pases a menos de 30 días.
Sin argumentos solo consulta. --execute paga extend_ttl con las cuentas del servidor.
Usa el entorno del proceso, sin cargar .env. No restaura datos archivados.
Salida JSON: 0 completo, 1 datos para revisar, 2 uso o fallo operativo.`;

// contracts/rumbo-pass/src/lib.rs: TTL_THRESHOLD. Margen para instancia, código
// y Attendees en la huella de cada operación, aun con el evento lleno.
const THRESHOLD = 30 * 17_280;
const BATCH = 25;

async function openRuntime() {
  const { getRpc, rumboPass } = await import("../src/server/stellar.ts");
  const { getRepo } = await import("../src/server/repo.ts");
  const { closeDb } = await import("../src/server/base/index.ts");
  const chain = process.env.RUMBO_CHAIN?.trim().toLowerCase();
  if (chain && chain !== "stellar") throw Error();
  return { rpc: getRpc(), repo: getRepo(), extendTtl: rumboPass.extendTtl, close: closeDb };
}

async function published(repo, report) {
  const contracts = new Map();
  for (const event of await repo.listEvents()) {
    if (!event.published) continue;
    const types = await repo.listTicketTypes(event.id);
    const ids = new Map(types.map((type) => [type.id, type.contractId ?? event.contractId]));
    for (const id of [event.contractId, ...ids.values()]) {
      if (!id) continue;
      if (!StrKey.isValidContract(id)) {
        report.issues.push({ event: event.slug, error: "invalid-contract" });
        continue;
      }
      if (!contracts.has(id)) contracts.set(id, new Set());
    }
    for (const pass of await repo.listPasses(event.id)) {
      if (pass.revokedAt || !["active", "checked_in"].includes(pass.status)) continue;
      const holders = contracts.get(ids.get(pass.ticketTypeId));
      if (!holders || !pass.account || !StrKey.isValidEd25519PublicKey(pass.account)) {
        report.issues.push({ event: event.slug, error: "missing-contract-or-account" });
        continue;
      }
      holders.add(pass.account);
    }
  }
  return contracts;
}

// DataKey::Attendees y DataKey::Pass(Address) son variantes de enum de Soroban.
function dataKey(contract, account) {
  const key = account ? nativeToScVal(["Pass", account], { type: ["symbol", "address"] })
    : nativeToScVal(["Attendees"], { type: ["symbol"] });
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: contract.address().toScAddress(), key, durability: xdr.ContractDataDurability.persistent,
  }));
}

async function inspect(rpc, keys, summary) {
  const { latestLedger, entries } = await rpc.getLedgerEntries(...keys.map(({ key }) => key));
  if (!Number.isInteger(latestLedger) || latestLedger <= 0 || latestLedger > 0xffffffff) throw Error();
  // El RPC puede omitir claves y no garantiza el orden.
  const byKey = new Map(entries.map((entry) => [entry.key.toXdr("base64"), entry]));
  return keys.map(({ key, name }) => {
    const entry = byKey.get(key.toXdr("base64"));
    if (!entry && name === "Attendees") return { due: false }; // se crea al primer check-in
    const until = entry?.liveUntilLedgerSeq;
    let error;
    if (!entry) error = "missing";
    else if (!Number.isInteger(until) || until < 0 || until > 0xffffffff) error = "unknown-ttl";
    else if (until < latestLedger) error = "archived";
    else if (until === latestLedger) error = "expires-now"; // ya no entra en el próximo ledger
    if (error) {
      summary.issues.push({ name, error });
      return { blocked: true };
    }
    return { due: until - latestLedger < THRESHOLD, val: entry.val };
  });
}

async function maintain(runtime, summary, accounts, covered, execute) {
  const { rpc } = runtime;
  const contract = new Contract(summary.contract);
  const [instance, list] = await inspect(rpc, [
    { key: contract.getFootprint(), name: "instance" }, { key: dataKey(contract), name: "Attendees" },
  ], summary);
  if (instance.blocked || list.blocked) return;
  if (instance.val.type !== "contractData" || instance.val.value.val.type !== "scvContractInstance") throw Error();
  const executable = instance.val.value.val.value.executable;
  if (executable.type !== "contractExecutableWasm") throw Error();
  const codeKey = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: executable.value }));
  const [code] = await inspect(rpc, [{ key: codeKey, name: "code" }], summary);
  if (code.blocked) return;
  const hash = codeKey.toXdr("base64");
  if (code.due && !covered.has(hash)) summary.due.push("code");
  if (instance.due) summary.due.push("instance");
  if (list.due) summary.due.push("Attendees");

  const due = [];
  for (let i = 0; i < accounts.length; i += BATCH) {
    const group = accounts.slice(i, i + BATCH);
    const keys = group.map((account, j) => ({ key: dataKey(contract, account), name: `Pass#${i + j + 1}` }));
    const states = await inspect(rpc, keys, summary);
    due.push(...group.filter((_, j) => states[j].due));
  }
  summary.holdersDue = due.length;
  summary.batches = Math.ceil(due.length / BATCH) || (summary.due.length ? 1 : 0);
  if (!summary.batches) return;
  // Cada llamada cubre también la instancia, la lista y el WASM compartido.
  if (execute) {
    for (let i = 0; i < summary.batches; i++) {
      const batch = due.slice(i * BATCH, (i + 1) * BATCH);
      summary.sending = i + 1;
      const { hash, extended } = await runtime.extendTtl(summary.contract, batch);
      summary.confirmed.push({ hash, extended });
      delete summary.sending;
      if (extended !== batch.length) summary.issues.push({ batch: i + 1, error: "unexpected-count" });
    }
  }
  covered.add(hash);
}

export async function main(args, { open = openRuntime, stdout = console.log, stderr = console.error } = {}) {
  if (args.length === 1 && args[0] === "--help") { stdout(HELP); return 0; }
  if (args.length && (args.length !== 1 || args[0] !== "--execute")) { stderr("Uso inválido. Consultá --help."); return 2; }
  const report = { execute: args.length === 1, contracts: [], issues: [] };
  let stage = "configuración de Stellar Testnet o base";
  try {
    const runtime = await open();
    try {
      stage = "red RPC: se requiere Stellar Testnet";
      if ((await runtime.rpc.getNetwork()).passphrase !== Networks.TESTNET) throw Error();
      stage = "lectura de eventos y pases";
      const covered = new Set();
      for (const [contract, accounts] of await published(runtime.repo, report)) {
        const summary = { contract, holders: accounts.size, due: [], confirmed: [], issues: [] };
        report.contracts.push(summary);
        stage = "lectura del ledger o formato de contrato";
        await maintain(runtime, summary, [...accounts], covered, report.execute);
      }
      stage = "cierre de la base";
    } finally {
      await runtime.close();
    }
  } catch {
    // No volcar errores del RPC o de la base: pueden incluir secretos.
    report.error = report.contracts.at(-1)?.sending ? "extend_ttl: comprobar la transacción y el TTL antes de reintentar" : stage;
  }
  stdout(JSON.stringify(report));
  if (report.error) return 2;
  return report.issues.length || report.contracts.some((item) => item.issues.length) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
