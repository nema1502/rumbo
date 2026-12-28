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
}

export async function findBadge(passId: string): Promise<SavedBadge | null> {
  const row = await getDb().one("SELECT * FROM badges WHERE pass_id = ?", [passId]);
  return row && { passId, contract: String(row.contract_id), number: Number(row.number), txHash: textOf(row.tx_hash), wallet: textOf(row.wallet) };
}

export async function saveBadge({ passId, contract, number, txHash, wallet }: SavedBadge): Promise<void> {
  await getDb().run("INSERT INTO badges (pass_id, contract_id, number, tx_hash, wallet, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", [passId, contract, number, txHash, wallet, now()]);
}

export async function saveWallet(passId: string, wallet: string, txHash: string | null): Promise<void> {
  await getDb().run("UPDATE badges SET wallet = ?, wallet_tx = ?, moved_at = ? WHERE pass_id = ?", [wallet, txHash, now(), passId]);
}
