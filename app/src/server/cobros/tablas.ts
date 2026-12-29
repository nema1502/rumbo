// In English: the tables of the booths that charge (migration 034). Every step of a payment is one conditional UPDATE, so
// two requests at the same moment can never both win.
//
// Las tablas de los stands que cobran (034-el-stand-cobra.sql). Cada paso de un pago es un solo UPDATE con su condición:
// de dos pedidos a la vez, uno cambia la fila y el otro ve que ya no puede. Nada de esto le pregunta a la red.
import { randomBytes, randomUUID } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { CHARGE_CODE_LENGTH, MAX_PRODUCTS, nextTone, type ChargeItem, type ChargeStatus, type Product } from "../../lib/cobros/reglas.ts";
import { base32Encode } from "../../lib/qr-codec.ts";
import { getDb, jsonParam, readJson, type Db, type Row } from "../base/index.ts";

const text = (v: unknown): string => String(v);
const textOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const now = (): string => new Date().toISOString();

let tablesThere = false;

/**
 * Postgres se migra aparte del despliegue: hasta que corra la 034 los stands no cobran, y el panel, el informe y los stands
 * siguen andando como antes. Se recuerda que las tablas están, nunca que faltan. SQLite migra al abrir.
 */
export async function chargeTablesReady(db: Db = getDb()): Promise<boolean> {
  if (tablesThere) return true;
  tablesThere = db.dialect !== "postgres" || Boolean((await db.one("SELECT to_regclass('stand_charges') IS NOT NULL AS ready"))?.ready);
  return tablesThere;
}

// ---------- La cuenta de cada stand ----------

export interface StandAccount {
  standId: string;
  publicKey: string;
  /** Ya existe en la red y acepta el USDC de prueba. */
  ready: boolean;
}

const secretContext = (standId: string): string => `stand_accounts.secret_key:${standId}`;
const rowToAccount = (r: Row): StandAccount => ({ standId: text(r.stand_id), publicKey: text(r.public_key), ready: r.ready === true || Number(r.ready) === 1 });

export async function getStandAccount(standId: string): Promise<StandAccount | null> {
  const row = await getDb().one("SELECT * FROM stand_accounts WHERE stand_id = ?", [standId]);
  return row ? rowToAccount(row) : null;
}

/** La cuenta del stand, con su llave. La llave se guarda antes de tocar la red: si se corta, el próximo intento sigue con la misma. */
export async function getOrCreateStandKey(standId: string): Promise<{ account: StandAccount; key: Keypair }> {
  const db = getDb();
  const fresh = Keypair.random();
  await db.run("INSERT INTO stand_accounts (stand_id, public_key, secret_key, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", [
    standId,
    fresh.publicKey(),
    db.secrets.sealText(fresh.secret(), secretContext(standId)),
    now(),
  ]);
  const row = await db.one("SELECT * FROM stand_accounts WHERE stand_id = ?", [standId]);
  if (!row) throw new Error(`No se pudo guardar la cuenta del stand ${standId}`);
  return { account: rowToAccount(row), key: Keypair.fromSecret(db.secrets.openText(row.secret_key, secretContext(standId))) };
}

export async function markStandAccountReady(standId: string): Promise<void> {
  await getDb().run("UPDATE stand_accounts SET ready = TRUE WHERE stand_id = ?", [standId]);
}

// ---------- La mesa ----------

const rowToProduct = (r: Row): Product => ({ id: text(r.id), name: text(r.name), cents: Number(r.cents), tone: Number(r.tone) });

export async function listProducts(standId: string): Promise<Product[]> {
  return (await getDb().all("SELECT * FROM stand_products WHERE stand_id = ? ORDER BY sort_order, created_at, id", [standId])).map(rowToProduct);
}

/** Suma un producto a la mesa, del color que se tocó o del menos usado. False si ya hay doce: dos celulares que suman a la vez no se pasan. */
export async function addProduct(standId: string, product: Pick<Product, "name" | "cents"> & { tone?: number }): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    // En Postgres dos instancias escriben a la vez de verdad: la fila del stand las pone en orden.
    if (tx.dialect === "postgres") await tx.one("SELECT id FROM stands WHERE id = ? FOR UPDATE", [standId]);
    const rows = await tx.all("SELECT tone, sort_order FROM stand_products WHERE stand_id = ?", [standId]);
    if (rows.length >= MAX_PRODUCTS) return false;
    const last = Math.max(-1, ...rows.map((r) => Number(r.sort_order)));
    const tone = product.tone ?? nextTone(rows.map((r) => Number(r.tone)));
    await tx.run("INSERT INTO stand_products (id, stand_id, name, cents, tone, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [randomUUID(), standId, product.name, product.cents, tone, last + 1, now()]);
    return true;
  });
}

export async function changeProduct(standId: string, { id, name, cents }: Omit<Product, "tone">): Promise<boolean> {
  return (await getDb().run("UPDATE stand_products SET name = ?, cents = ? WHERE id = ? AND stand_id = ?", [name, cents, id, standId])) === 1;
}

export async function removeProduct(standId: string, id: string): Promise<boolean> {
  return (await getDb().run("DELETE FROM stand_products WHERE id = ? AND stand_id = ?", [id, standId])) === 1;
}

// ---------- Los cobros ----------

/** Una transacción firmada: su hash alcanza para saber cómo terminó, y mandarla otra vez no la repite. */
export interface SignedPayment {
  hash: string;
  xdr: string;
  builtAt: string;
  /** Después de esta hora la red ya no la incluye. */
  expiresAt: string;
}

export interface Charge {
  code: string;
  standId: string;
  eventId: string;
  items: ChargeItem[];
  cents: number;
  status: ChargeStatus;
  createdAt: string;
  expiresAt: string;
  seenAt: string | null;
  /** La marca de quien la paga o la pagó (comprador.ts). No dice qué credencial es. Null en una cuenta paga: ya se borraron los datos de esa persona. */
  payerMark: string | null;
  txHash: string | null;
  /** La transacción que todavía no se sabe cómo terminó. */
  pending: SignedPayment | null;
  paidAt: string | null;
}

function rowToCharge(r: Row): Charge {
  const hash = textOrNull(r.tx_hash);
  const pending = r.status === "paying" && hash && r.tx_xdr ? { hash, xdr: text(r.tx_xdr), builtAt: text(r.tx_built_at), expiresAt: text(r.tx_expires_at) } : null;
  return {
    code: text(r.code),
    standId: text(r.stand_id),
    eventId: text(r.event_id),
    items: readJson<ChargeItem[]>(r.items_json),
    cents: Number(r.cents),
    status: text(r.status) as ChargeStatus,
    createdAt: text(r.created_at),
    expiresAt: text(r.expires_at),
    seenAt: textOrNull(r.seen_at),
    payerMark: textOrNull(r.payer_mark),
    txHash: hash,
    pending,
    paidAt: textOrNull(r.paid_at),
  };
}

export async function getCharge(code: string): Promise<Charge | null> {
  const row = await getDb().one("SELECT * FROM stand_charges WHERE code = ?", [code]);
  return row ? rowToCharge(row) : null;
}

export async function getChargeByClientId(clientId: string): Promise<Charge | null> {
  const row = await getDb().one("SELECT * FROM stand_charges WHERE client_id = ?", [clientId]);
  return row ? rowToCharge(row) : null;
}

/** Ocho bytes al azar dan trece letras en base32: se usan las primeras diez. */
const newCode = (): string => base32Encode(new Uint8Array(randomBytes(8))).slice(0, CHARGE_CODE_LENGTH);

/** Anota un cobro y lo devuelve. Con un clientId que ya estaba devuelve aquel: quien llama mira de qué stand es. */
export async function saveCharge(input: { clientId: string; standId: string; eventId: string; items: ChargeItem[]; cents: number; expiresAt: string }): Promise<Charge> {
  const db = getDb();
  // Con cincuenta bits un código repetido no pasa nunca; si pasara, se prueba con otro.
  for (let attempt = 0; attempt < 5; attempt++) {
    await db.run(
      `INSERT INTO stand_charges (code, client_id, stand_id, event_id, items_json, cents, created_at, expires_at) VALUES (?, ?, ?, ?, ${jsonParam(db)}, ?, ?, ?) ON CONFLICT DO NOTHING`,
      [newCode(), input.clientId, input.standId, input.eventId, JSON.stringify(input.items), input.cents, now(), input.expiresAt],
    );
    const saved = await getChargeByClientId(input.clientId);
    if (saved) return saved;
  }
  throw new Error("No se pudo guardar el cobro");
}

/** Cuántos cobros de ese stand siguen esperando. */
export async function countWaiting(standId: string): Promise<number> {
  return Number((await getDb().one("SELECT COUNT(*) AS n FROM stand_charges WHERE stand_id = ? AND status = 'open' AND expires_at > ?", [standId, now()]))?.n ?? 0);
}

/** Los cobros que nadie pagó se borran al rato, los de todo el evento: solo queda lo vendido. Uno que se está pagando no se toca nunca. */
export async function dropUnpaid(eventId: string, expiredBefore: string): Promise<void> {
  await getDb().run("DELETE FROM stand_charges WHERE event_id = ? AND status IN ('open', 'cancelled') AND expires_at < ?", [eventId, expiredBefore]);
}

/** Cuántos cobros sin pagar guarda un evento entre todos sus stands, contando los anulados y los que recién vencieron. */
export async function countUnpaid(eventId: string): Promise<number> {
  return Number((await getDb().one("SELECT COUNT(*) AS n FROM stand_charges WHERE event_id = ? AND status IN ('open', 'cancelled')", [eventId]))?.n ?? 0);
}

/** Que alguien tiene la cuenta abierta en su celular, o (con false) que dijo que no. Solo mientras nadie la pague. */
export async function markSeen(code: string, seen: boolean): Promise<void> {
  await getDb().run(`UPDATE stand_charges SET seen_at = ? WHERE code = ? AND status = 'open' AND seen_at IS ${seen ? "" : "NOT "}NULL`, [seen ? now() : null, code]);
}

export async function cancelCharge(code: string, standId: string): Promise<boolean> {
  return (await getDb().run("UPDATE stand_charges SET status = 'cancelled' WHERE code = ? AND stand_id = ? AND status = 'open'", [code, standId])) === 1;
}

/**
 * Toma el cobro para quien hace esa marca y deja anotada su transacción, ya firmada y todavía sin mandar. Es el único paso que
 * habilita a mandar algo: si devuelve false, otro pedido llegó antes (o venció, o el stand lo anuló) y no se manda nada.
 * `db`: la transacción donde se tomó el pase de quien paga (pagar.ts, claim).
 */
export async function claimCharge(db: Db, code: string, payerMark: string, tx: SignedPayment): Promise<boolean> {
  const changed = await db.run(
    `UPDATE stand_charges SET status = 'paying', payer_mark = ?, tx_hash = ?, tx_xdr = ?, tx_built_at = ?, tx_expires_at = ?
     WHERE code = ? AND status = 'open' AND expires_at > ?`,
    [payerMark, tx.hash, tx.xdr, tx.builtAt, tx.expiresAt, code, now()],
  );
  return changed === 1;
}

/** El pago entró. Solo con el hash que está anotado. */
export async function markPaid(code: string, hash: string, paidAt: string): Promise<boolean> {
  return (await getDb().run("UPDATE stand_charges SET status = 'paid', paid_at = ?, tx_xdr = NULL WHERE code = ? AND tx_hash = ? AND status = 'paying'", [paidAt, code, hash])) === 1;
}

/** Esa transacción no entró ni va a entrar: el cobro vuelve a esperar. Solo con el hash que está anotado. */
export async function reopenCharge(code: string, hash: string): Promise<boolean> {
  const changed = await getDb().run(
    `UPDATE stand_charges SET status = 'open', payer_mark = NULL, tx_hash = NULL, tx_xdr = NULL, tx_built_at = NULL, tx_expires_at = NULL
     WHERE code = ? AND tx_hash = ? AND status = 'paying'`,
    [code, hash],
  );
  return changed === 1;
}

/** Los cobros que quedaron pagándose desde antes de esa hora: los de un evento, o los de un solo stand. */
export async function listStuck(where: { eventId: string } | { standId: string }, builtBefore: string, limit: number): Promise<Charge[]> {
  const [column, id] = "eventId" in where ? ["event_id", where.eventId] : ["stand_id", where.standId];
  return (await getDb().all(`SELECT * FROM stand_charges WHERE ${column} = ? AND status = 'paying' AND tx_built_at < ? ORDER BY tx_built_at LIMIT ?`, [id, builtBefore, limit])).map(rowToCharge);
}

// ---------- Lo vendido ----------

/** Lo que vendió un stand, lo último primero. */
export async function listSales(standId: string): Promise<Charge[]> {
  return (await getDb().all("SELECT * FROM stand_charges WHERE stand_id = ? AND status = 'paid' ORDER BY paid_at DESC, code", [standId])).map(rowToCharge);
}

export interface SalesTally {
  count: number;
  cents: number;
}

/** Cuántas ventas y cuánto, por stand. Los stands que no vendieron no vienen. */
export async function salesByStand(eventId: string): Promise<Map<string, SalesTally>> {
  const rows = await getDb().all("SELECT stand_id, COUNT(*) AS n, SUM(cents) AS cents FROM stand_charges WHERE event_id = ? AND status = 'paid' GROUP BY stand_id", [eventId]);
  return new Map(rows.map((r) => [text(r.stand_id), { count: Number(r.n), cents: Number(r.cents) }]));
}

/** Saca un stand, salvo que haya vendido o esté vendiendo: su plata quedaría sin dueño. False si por eso no se puede. */
export async function removeUnlessSold(standId: string): Promise<boolean> {
  if (!(await chargeTablesReady())) return (await getDb().run("DELETE FROM stands WHERE id = ?", [standId])) === 1;
  return getDb().transaction(async (tx) => {
    // En Postgres un pago puede entrar mientras se borra. Con el stand y sus cobros tomados, o entró antes y se ve, o ya no entra.
    if (tx.dialect === "postgres") {
      await tx.one("SELECT id FROM stands WHERE id = ? FOR UPDATE", [standId]);
      await tx.all("SELECT code FROM stand_charges WHERE stand_id = ? FOR UPDATE", [standId]);
    }
    if (await tx.one("SELECT 1 AS sold FROM stand_charges WHERE stand_id = ? AND status IN ('paying', 'paid') LIMIT 1", [standId])) return false;
    // La cuenta va primero, y a mano: mientras esté, la base no deja borrar el stand.
    await tx.run("DELETE FROM stand_accounts WHERE stand_id = ?", [standId]);
    return (await tx.run("DELETE FROM stands WHERE id = ?", [standId])) === 1;
  });
}
