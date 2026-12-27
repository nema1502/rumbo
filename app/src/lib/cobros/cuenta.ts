// In English: the bill that a booth builds by tapping. Pure functions: what each tap does and how much it adds up to.
//
// La cuenta que el stand arma tocando: qué hace cada toque y cuánto suma. Sin pantalla y sin red.
import { MAX_CHARGE_CENTS, MAX_QTY, type ChargeItem, type Product } from "./reglas.ts";

/** Cuántos de cada producto, por id, en el orden en que se tocaron, y lo que se sumó con el teclado. */
export interface Bill {
  lines: ReadonlyArray<{ id: string; qty: number }>;
  looseCents: number;
}

export const EMPTY_BILL: Bill = { lines: [], looseCents: 0 };

const priceOf = (products: readonly Product[], id: string): number => products.find((p) => p.id === id)?.cents ?? 0;

export function billCents(products: readonly Product[], bill: Bill): number {
  return bill.lines.reduce((sum, { id, qty }) => sum + priceOf(products, id) * qty, bill.looseCents);
}

export const qtyOf = (bill: Bill, id: string): number => bill.lines.find((l) => l.id === id)?.qty ?? 0;

export const isEmpty = (bill: Bill): boolean => bill.lines.length === 0 && bill.looseCents === 0;

/** Suma uno. Devuelve la misma cuenta si no entra: el toque no hizo nada, y la pantalla lo puede decir. */
export function addOne(products: readonly Product[], bill: Bill, id: string): Bill {
  const price = priceOf(products, id);
  const qty = qtyOf(bill, id);
  if (price <= 0 || qty >= MAX_QTY || billCents(products, bill) + price > MAX_CHARGE_CENTS) return bill;
  const lines = qty === 0 ? [...bill.lines, { id, qty: 1 }] : bill.lines.map((l) => (l.id === id ? { id, qty: qty + 1 } : l));
  return { ...bill, lines };
}

/** Saca uno. Con el último, la línea se va. */
export function takeOne(bill: Bill, id: string): Bill {
  return { ...bill, lines: bill.lines.map((l) => (l.id === id ? { id, qty: l.qty - 1 } : l)).filter((l) => l.qty > 0) };
}

/** El monto suelto que se escribió con el teclado. Si con eso se pasa del tope, queda como estaba. */
export function withLoose(products: readonly Product[], bill: Bill, looseCents: number): Bill {
  const next = { ...bill, looseCents };
  return billCents(products, next) > MAX_CHARGE_CENTS ? bill : next;
}

/** Cuánto más se puede escribir con el teclado sin pasarse del tope. */
export const roomForLoose = (products: readonly Product[], bill: Bill): number => MAX_CHARGE_CENTS - billCents(products, { ...bill, looseCents: 0 });

/** Lo que ya no está en la mesa (lo sacó otro celular del mismo stand) se va también de la cuenta. */
export function keepKnown(products: readonly Product[], bill: Bill): Bill {
  const lines = bill.lines.filter((l) => products.some((p) => p.id === l.id));
  return lines.length === bill.lines.length ? bill : { ...bill, lines };
}

/** La cuenta como la ve quien paga, con el nombre y el precio de cada cosa. */
export function billItems(products: readonly Product[], bill: Bill): ChargeItem[] {
  const items = bill.lines.flatMap(({ id, qty }): ChargeItem[] => {
    const product = products.find((p) => p.id === id);
    return product ? [{ name: product.name, cents: product.cents, qty, tone: product.tone }] : [];
  });
  return bill.looseCents > 0 ? [...items, { name: null, cents: bill.looseCents, qty: 1 }] : items;
}
