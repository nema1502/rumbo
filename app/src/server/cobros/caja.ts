// In English: the booth's side. The products on its table, the bill it builds by tapping, and what it has sold today. Prices
// always come from the database: the phone says what was tapped, never how much it costs.
//
// El lado del stand: lo que tiene en la mesa, la cuenta que arma tocando y lo que lleva vendido hoy. Los precios salen
// siempre de la base: el celular dice qué se tocó y cuánto espera que sume, y si no coincide no se cobra.
import { CHARGE_TTL_MS, MAX_CHARGE_CENTS, MAX_PRODUCTS, MAX_QTY, PRODUCT_NAME_MAX, isChargeAmount, isTone, phaseOf, type ChargeItem, type ChargePhase, type Product } from "../../lib/cobros/reglas.ts";
import { stationCodesExpired } from "../../lib/station-code.ts";
import { sameDay } from "../../i18n/index.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import type { EventRecord } from "../repo.ts";
import { solanaEnabled } from "../solana/index.ts";
import { cleanLine, type Stand } from "../stands.ts";
import { chargeAttempts } from "./frenos.ts";
import { currentCharge } from "./pagar.ts";
import { addProduct, cancelCharge, changeProduct, chargeTablesReady, countUnpaid, countWaiting, dropUnpaid, getStandAccount, listProducts, listSales, listStuck, removeProduct, saveCharge, type Charge, type SalesTally } from "./tablas.ts";

export type TillErrorCode = "closed" | "invalid_name" | "invalid_price" | "full" | "not_found" | "empty" | "too_much" | "changed" | "too_many" | "bad_request" | "paying";

/** Un pedido del stand que no se puede cumplir. `code` es estable, para que la ruta conteste con él. */
export class TillError extends Error {
  readonly code: TillErrorCode;
  constructor(code: TillErrorCode) {
    super(code);
    this.name = "TillError";
    this.code = code;
  }
}

/** Los stands cobran solo sobre Stellar, y con la base al día: en la edición de Solana, o sin la migración 034, no se ofrece. */
export const chargesEnabled = async (): Promise<boolean> => !solanaEnabled() && (await chargeTablesReady());

/** Un stand cobra en un evento publicado, y hasta que vence su código: un día después del final. */
export const canCharge = (event: Pick<EventRecord, "published" | "startsAt" | "endsAt">): boolean => !solanaEnabled() && event.published && !stationCodesExpired(event);

// ---------- Lo que ve ----------

/**
 * Una venta, para el stand y para quien organiza. Va sin el código de su cuenta: quien organiza tiene el enlace de cada
 * credencial, y con los dos podría preguntar, de a una, quién la pagó.
 */
export interface Sale {
  at: string;
  items: ChargeItem[];
  cents: number;
  /** La transferencia, en el explorador público. */
  url: string;
}

export interface Till {
  stand: Pick<Stand, "id" | "name" | "logoUrl">;
  event: Pick<EventRecord, "name" | "slug" | "timezone">;
  /** Si ahora se puede cobrar. */
  open: boolean;
  products: Product[];
  today: SalesTally;
  all: SalesTally;
  /** Las últimas, la más nueva primero. Sin quién compró: ni el stand ni quien organiza lo ven. */
  sales: Sale[];
  /** Su cuenta en el explorador público, para ver el saldo sin preguntarle a Rumbo. Null hasta el primer cobro. */
  accountUrl: string | null;
}

/** Cuántas ventas lleva la pantalla. La planilla las trae todas. */
const SHOWN_SALES = 60;

export const toSale = (charge: Charge): Sale => ({
  at: charge.paidAt ?? charge.createdAt,
  items: charge.items,
  cents: charge.cents,
  url: explorerUrl(reportNetwork(), "tx", charge.txHash ?? ""),
});

const tally = (sales: readonly Sale[]): SalesTally => ({ count: sales.length, cents: sales.reduce((sum, s) => sum + s.cents, 0) });

/** Los pagos que quedaron a medias (se cortó el servidor) se resuelven cuando alguien mira la caja. De a pocos. */
export async function settleStuck(where: { eventId: string } | { standId: string }): Promise<void> {
  const stuck = await listStuck(where, new Date(Date.now() - 15_000).toISOString(), 8);
  await Promise.all(stuck.map((charge) => currentCharge(charge.code)));
}

export async function tillOf(stand: Stand, event: EventRecord): Promise<Till> {
  await settleStuck({ standId: stand.id });
  const [products, charges, account] = await Promise.all([listProducts(stand.id), listSales(stand.id), getStandAccount(stand.id)]);
  const sales = charges.map(toSale);
  const now = new Date();
  return {
    stand: { id: stand.id, name: stand.name, logoUrl: stand.logoUrl },
    event: { name: event.name, slug: event.slug, timezone: event.timezone },
    open: canCharge(event),
    products,
    today: tally(sales.filter((sale) => sameDay(sale.at, now, event.timezone))),
    all: tally(sales),
    sales: sales.slice(0, SHOWN_SALES),
    accountUrl: account?.ready ? explorerUrl(reportNetwork(), "account", account.publicKey) : null,
  };
}

// ---------- La mesa ----------

/** Suma un producto, o cambia uno si trae su id. */
export async function saveProduct(standId: string, input: { id?: unknown; name?: unknown; cents?: unknown; tone?: unknown }): Promise<void> {
  const name = cleanLine(input.name, PRODUCT_NAME_MAX);
  if (!name) throw new TillError("invalid_name");
  if (!isChargeAmount(input.cents)) throw new TillError("invalid_price");
  if (input.id === undefined || input.id === null) {
    if (!(await addProduct(standId, { name, cents: input.cents, ...(isTone(input.tone) ? { tone: input.tone } : {}) }))) throw new TillError("full");
    return;
  }
  if (typeof input.id !== "string" || !(await changeProduct(standId, { id: input.id, name, cents: input.cents }))) throw new TillError("not_found");
}

export async function dropProduct(standId: string, id: unknown): Promise<void> {
  if (typeof id !== "string" || !(await removeProduct(standId, id))) throw new TillError("not_found");
}

// ---------- Cobrar ----------

/** El cobro como lo ve el stand mientras espera. */
export interface OpenCharge {
  code: string;
  items: ChargeItem[];
  cents: number;
  phase: ChargePhase;
  expiresAt: string;
}

export const toOpenCharge = (charge: Charge): OpenCharge => ({ code: charge.code, items: charge.items, cents: charge.cents, phase: phaseOf(charge), expiresAt: charge.expiresAt });

const CLIENT_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
/** Cuántos cobros sin pagar puede tener esperando un stand entre todos sus celulares. */
const MAX_WAITING = 20;
/** Y cuántos sin pagar guarda un evento entero, con los de la última hora: así armar cobros sin parar no llena la base. */
const MAX_UNPAID = 20_000;
/** Lo que nadie pagó se borra una hora después de vencer. */
const FORGET_MS = 60 * 60_000;

/** Lo que se tocó, con el precio de la base. */
function priced(products: readonly Product[], lines: unknown, looseCents: unknown): ChargeItem[] {
  if (!Array.isArray(lines) || lines.length > MAX_PRODUCTS) throw new TillError("bad_request");
  const seen = new Set<string>();
  const items = lines.map((line: unknown): ChargeItem => {
    const { id, qty } = (line && typeof line === "object" ? line : {}) as { id?: unknown; qty?: unknown };
    if (typeof id !== "string" || seen.has(id) || typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new TillError("bad_request");
    seen.add(id);
    const product = products.find((p) => p.id === id);
    if (!product) throw new TillError("changed");
    return { name: product.name, cents: product.cents, qty, tone: product.tone };
  });
  if (looseCents === undefined || looseCents === 0) return items;
  if (!isChargeAmount(looseCents)) throw new TillError("bad_request");
  return [...items, { name: null, cents: looseCents, qty: 1 }];
}

/**
 * Arma un cobro. `clientId` lo pone el celular del stand: pedirlo dos veces (se cortó la señal) devuelve el mismo. `cents`
 * es lo que el stand vio en su pantalla: si los precios cambiaron en otro celular y no suma eso, no se cobra.
 */
export async function createCharge(stand: Stand, event: EventRecord, input: { clientId?: unknown; lines?: unknown; looseCents?: unknown; cents?: unknown }): Promise<OpenCharge> {
  if (!canCharge(event)) throw new TillError("closed");
  if (typeof input.clientId !== "string" || !CLIENT_ID_RE.test(input.clientId)) throw new TillError("bad_request");
  const items = priced(await listProducts(stand.id), input.lines, input.looseCents);
  const cents = items.reduce((sum, item) => sum + item.cents * item.qty, 0);
  if (cents === 0) throw new TillError("empty");
  if (cents > MAX_CHARGE_CENTS) throw new TillError("too_much");
  if (cents !== input.cents) throw new TillError("changed");

  await dropUnpaid(event.id, new Date(Date.now() - FORGET_MS).toISOString());
  if ((await chargeAttempts().take(stand.id)) > 0 || (await countWaiting(stand.id)) >= MAX_WAITING || (await countUnpaid(event.id)) >= MAX_UNPAID) throw new TillError("too_many");
  const charge = await saveCharge({ clientId: input.clientId, standId: stand.id, eventId: event.id, items, cents, expiresAt: new Date(Date.now() + CHARGE_TTL_MS).toISOString() });
  // Ese id ya era de otro stand, o de otra cuenta de este: no se le muestra lo ajeno.
  if (charge.standId !== stand.id || charge.cents !== cents) throw new TillError("bad_request");
  return toOpenCharge(charge);
}

/** Anula un cobro que nadie pagó. Si ya lo están pagando, no se puede: la plata está en camino. */
export async function cancel(stand: Stand, code: unknown): Promise<void> {
  if (typeof code !== "string") throw new TillError("bad_request");
  if (await cancelCharge(code, stand.id)) return;
  const charge = await currentCharge(code);
  if (!charge || charge.standId !== stand.id) throw new TillError("not_found");
  if (charge.status === "paying" || charge.status === "paid") throw new TillError("paying");
}
