// Lo que se guarda de las insignias (049-insignias.sql): el contrato de cada evento y cuál es la de cada credencial. Es para mostrarlas
// sin preguntarle a la red cada vez. Quién la tiene de verdad lo dice el contrato.
import { getDb, type Row } from "../base/index.ts";
import { solanaEnabled } from "../solana/index.ts";

const now = (): string => new Date().toISOString();
const textOf = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

let ready = false;

/** Si acá hay insignias: en Stellar y con sus tablas. Postgres se migra aparte del despliegue; se recuerda que están, nunca que faltan. */
export async function badgesReady(): Promise<boolean> {
  if (solanaEnabled()) return false;
  if (ready) return true;
  const db = getDb();
  ready = db.dialect !== "postgres" || Boolean((await db.one("SELECT to_regclass('badges') IS NOT NULL AS ready"))?.ready);
  return ready;
}

/** El contrato de las insignias de un evento. */
export interface BadgeCollection {
  contract: string;
  eventId: string;
  /** El contrato del evento, el que dice quién entró. */
  pass: string;
}

const collectionOf = (row: Row | null): BadgeCollection | null => row && { contract: String(row.contract_id), eventId: String(row.event_id), pass: String(row.pass_contract) };

export const findCollection = async (pass: string, wasm: string): Promise<BadgeCollection | null> =>
  collectionOf(await getDb().one("SELECT * FROM badge_contracts WHERE pass_contract = ? AND wasm = ?", [pass, wasm]));

export const collectionAt = async (contract: string): Promise<BadgeCollection | null> => collectionOf(await getDb().one("SELECT * FROM badge_contracts WHERE contract_id = ?", [contract]));

export async function saveCollection({ contract, eventId, pass }: BadgeCollection, wasm: string): Promise<void> {
  await getDb().run("INSERT INTO badge_contracts (contract_id, event_id, pass_contract, wasm, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", [contract, eventId, pass, wasm, now()]);
}

export interface SavedBadge {
  passId: string;
  contract: string;
  number: number;
  /** La transacción que la dio. Null si la mandó otra persona. */
  txHash: string | null;
  wallet: string | null;
  /** Undefined mientras falta la migración 056. */
  burnState?: "pending" | "burned" | null;
}

/** La prueba pública no debe mostrar una insignia que se está borrando o ya se borró. */
export async function findBadge(passId: string): Promise<SavedBadge | null> {
  const badge = await badgeRecord(passId);
  return badge?.burnState ? null : badge;
}

/** Solo para gestionar la insignia: conserva también los borrados para no volver a emitirla. */
export async function badgeRecord(passId: string): Promise<SavedBadge | null> {
  const row = await getDb().one("SELECT * FROM badges WHERE pass_id = ?", [passId]);
  if (!row) return null;
  const burnState = row.burn_state;
  if (burnState !== undefined && burnState !== null && burnState !== "pending" && burnState !== "burned") throw new Error("Estado de insignia desconocido");
  return { passId, contract: String(row.contract_id), number: Number(row.number), txHash: textOf(row.tx_hash), wallet: textOf(row.wallet), burnState };
}

/** Un nodo atrasado puede mostrar una dueña aun después de un borrado confirmado. */
export async function wasBurned(contract: string, number: number): Promise<boolean> {
  const row = await getDb().one("SELECT * FROM badges WHERE contract_id = ? AND number = ?", [contract, number]);
  return row?.burn_state === "burned";
}

/** La clave ya se verificó al entrar. Después de obtener la llave, comprobar en una sola lectura
 * que siguen siendo la misma credencial, la misma cuenta en custodia y la misma insignia. */
export async function burnAccess(
  { passId, contract, number }: SavedBadge, collection: BadgeCollection, personId: string, account: string, key: string,
): Promise<"none" | "revoked" | "yours" | null> {
  const row = await getDb().one(
    `SELECT p.revoked_at, w.public_key, b.wallet, b.burn_state
       FROM passes p
       JOIN pass_access a ON a.pass_id = p.id
       JOIN ticket_types t ON t.id = p.ticket_type_id
       JOIN events e ON e.id = p.event_id
       JOIN badges b ON b.pass_id = p.id AND b.number = p.chain_number
       LEFT JOIN wallet_links w ON w.person_id = p.person_id
      WHERE p.id = ? AND a.access_key = ? AND p.status <> 'pending' AND p.person_id = ? AND p.account = ?
        AND p.event_id = ? AND COALESCE(t.contract_id, e.contract_id) = ? AND b.contract_id = ? AND b.number = ?`,
    [passId, key, personId, account, collection.eventId, collection.pass, contract, number],
  );
  if (!row) return "none";
  if (row.revoked_at) return "revoked";
  if (row.wallet || row.burn_state === "burned") return "none";
  return row.public_key === account ? "yours" : null;
}

/** Solo quien pasó de NULL a pending puede deshacer esa marca si no llega a enviar. */
export async function beginBurn({ passId, contract, number }: SavedBadge): Promise<boolean> {
  const changed = await getDb().run(
    "UPDATE badges SET burn_state = ? WHERE pass_id = ? AND contract_id = ? AND number = ? AND wallet IS NULL AND burn_state IS NULL",
    ["pending", passId, contract, number],
  );
  if (changed) return true;
  const prior = await badgeRecord(passId);
  if (prior?.contract === contract && prior.number === number && !prior.wallet && prior.burnState === "pending") return false;
  throw new Error("Cambió la insignia antes de borrarla");
}

export async function cancelPendingBurn({ passId, contract, number }: SavedBadge): Promise<void> {
  await getDb().run(
    "UPDATE badges SET burn_state = NULL WHERE pass_id = ? AND contract_id = ? AND number = ? AND wallet IS NULL AND burn_state = 'pending'",
    [passId, contract, number],
  );
}

export async function saveBurn({ passId, contract, number }: SavedBadge): Promise<void> {
  const changed = await getDb().run(
    "UPDATE badges SET burn_state = ? WHERE pass_id = ? AND contract_id = ? AND number = ? AND wallet IS NULL AND (burn_state IS NULL OR burn_state = 'pending')",
    ["burned", passId, contract, number],
  );
  if (!changed && !(await wasBurned(contract, number))) throw new Error("Cambió la insignia antes de borrarla");
}

export async function saveBadge({ passId, contract, number, txHash, wallet, burnState }: SavedBadge): Promise<void> {
  if (burnState === "burned") {
    if (await getDb().one("SELECT name FROM schema_migrations WHERE name = ?", ["056-borrar-insignia.sql"])) {
      await getDb().run("INSERT INTO badges (pass_id, contract_id, number, created_at, burn_state) VALUES (?, ?, ?, ?, 'burned') ON CONFLICT DO NOTHING", [passId, contract, number, now()]);
    }
    return;
  }
  await getDb().run("INSERT INTO badges (pass_id, contract_id, number, tx_hash, wallet, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", [passId, contract, number, txHash, wallet, now()]);
}

export async function saveWallet({ passId, burnState }: SavedBadge, wallet: string, txHash: string | null): Promise<void> {
  const params = [wallet, txHash, now(), passId];
  if (burnState === undefined) {
    await getDb().run("UPDATE badges SET wallet = ?, wallet_tx = ?, moved_at = ? WHERE pass_id = ?", params);
    return;
  }
  // Un traslado confirmado descarta el borrado pendiente, pero nunca revierte uno confirmado.
  const changed = await getDb().run(
    "UPDATE badges SET wallet = ?, wallet_tx = ?, moved_at = ?, burn_state = NULL WHERE pass_id = ? AND (burn_state IS NULL OR burn_state = 'pending')",
    params,
  );
  if (!changed) throw new Error("Cambió la insignia antes de guardar la billetera");
}
