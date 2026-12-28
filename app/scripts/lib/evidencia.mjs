import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { patiently } from "./patience.mjs";

// Solo las columnas necesarias. No abrimos el repo de SQLite: migra al abrir.
async function snapshot(all, slug) {
  const [event] = await all("SELECT id, contract_id FROM events WHERE slug = ?", [slug]);
  if (!event) throw new Error(`no hay un evento en /e/${slug}`);
  const rows = (sql) => all(sql, [event.id]);
  const types = await rows("SELECT id, contract_id FROM ticket_types WHERE event_id = ? ORDER BY id");
  const history = await rows("SELECT contract_id FROM event_contracts WHERE event_id = ? ORDER BY contract_id");
  const passes = await rows("SELECT id, ticket_type_id, account, status, tx_hash, issue_target FROM passes WHERE event_id = ? ORDER BY id");
  const scans = await rows(`SELECT pass_id, tx_hash, 'check_in' AS kind FROM checkins WHERE event_id = ? AND tx_hash IS NOT NULL`);
  const redemptions = await rows(`SELECT pass_id, tx_hash, 'redeem' AS kind FROM redemptions WHERE event_id = ? AND tx_hash IS NOT NULL`);
  // Igual que el panel: un canje por beneficio otorgado y pase, sin dobles.
  const redeemed = await rows(`SELECT DISTINCT r.pass_id, r.benefit_id FROM redemptions r
    JOIN pass_benefits pb ON pb.pass_id = r.pass_id AND pb.benefit_id = r.benefit_id
    WHERE r.event_id = ? AND r.duplicate = FALSE`);
  const totals = {
    issued: passes.filter(p => p.status !== "pending").length,
    checkedIn: passes.filter(p => p.status === "checked_in").length,
    redeemed: redeemed.length,
  };
  return { event, types, history, passes, transactions: [...scans, ...redemptions], totals };
}

async function readSource({ file, db, slug }) {
  if (db) return db.transaction(async tx => {
    await tx.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    return snapshot(tx.all.bind(tx), slug);
  });
  const sqlite = new DatabaseSync(file, { readOnly: true });
  try {
    sqlite.exec("BEGIN");
    return await snapshot((sql, params) => sqlite.prepare(sql).all(...params), slug);
  } finally {
    sqlite.close();
  }
}

async function receipt(transaction, kind, hash) {
  if (!/^[a-f0-9]{64}$/i.test(hash)) throw new Error(`"${hash}" no es una transacción de Stellar`);
  const tx = await transaction(hash);
  if (tx.hash !== hash || !Number.isSafeInteger(tx.ledger) || tx.ledger <= 0 || typeof tx.successful !== "boolean") throw new Error(`Horizon contestó otra cosa por la transacción ${hash}`);
  return { kind, hash, ledger: tx.ledger, result: tx.successful ? "success" : "failed", createdAt: tx.created_at };
}

export async function exportEvidence({ note = () => {}, ...options }) {
  const { output } = options;
  // Son cientos de pedidos seguidos a la red de prueba: que uno conteste mal no tira todo lo leído.
  const insist = (what, work) => (...args) => patiently(what, () => work(...args), { tries: 5, note });
  const transaction = insist("Horizon", options.transaction);
  const chain = Object.fromEntries(["info", "attendees", "status"].map((name) => [name, insist("Stellar", options.chain[name])]));
  const { event, types, history, passes, transactions, totals } = await readSource(options);
  const byType = new Map(types.map(t => [t.id, t.contract_id ?? event.contract_id]));
  const ids = new Set([event.contract_id, ...byType.values(), ...history.map(row => row.contract_id)].filter(Boolean));
  const byPass = new Map(passes.map(p => [p.id, p.tx_hash ? [{ kind: "issue", tx_hash: p.tx_hash }] : []]));
  for (const tx of transactions) byPass.get(tx.pass_id).push(tx);

  // Una emisión interrumpida puede tener destino y hash, pero todavía no cuenta en el pase.
  const groups = new Map();
  for (const pass of passes) {
    const [target, account] = pass.issue_target ? JSON.parse(pass.issue_target) : [];
    const id = target ?? byType.get(pass.ticket_type_id);
    if (!id) throw new Error("hay una credencial sin contrato: terminá de publicar el evento");
    ids.add(id);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push({ account: pass.account ?? account ?? null, hashes: byPass.get(pass.id) });
  }
  if (!ids.size) throw new Error("el evento todavía no tiene contratos");
  const contracts = [];
  for (const contractId of ids) {
    const info = await chain.info(contractId);
    const attendees = await chain.attendees(contractId);
    const credentials = [];
    for (const { account, hashes } of groups.get(contractId) ?? []) {
      const status = account ? await chain.status(contractId, account) : null;
      const receipts = [];
      for (const { kind, tx_hash } of hashes) receipts.push(await receipt(transaction, kind, tx_hash));
      credentials.push({ account, status, transactions: receipts });
    }
    contracts.push({ contractId, info, attendees, passes: credentials });
  }
  const data = { network: "stellar-testnet", generatedAt: new Date().toISOString(), totals, contracts };
  const json = JSON.stringify(data, (_, value) => typeof value === "bigint" ? String(value) : value, 2);
  mkdirSync(output, { recursive: true, mode: 0o700 });
  writeFileSync(join(output, "evidencia.json"), `${json}\n`, { flag: "wx", mode: 0o600 });
  return totals;
}
