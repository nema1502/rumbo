// In English: what the booths sold. Per booth and in total for the organizer, only the total for the sponsor, and a
// spreadsheet for the booth. Never who bought what.
//
// Lo que vendieron los stands: por stand y en total para quien organiza, solo el total para quien auspicia, y una planilla
// para el stand. Nunca quién compró qué.
import { translate, type Lang } from "../../i18n/index.ts";
import { moneyText } from "../../lib/cobros/monto.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { csvCell } from "../panel.ts";
import type { EventRecord } from "../repo.ts";
import { listStands, type Stand } from "../stands.ts";
import { chargesEnabled, settleStuck, toSale } from "./caja.ts";
import { getStandAccount, listSales, salesByStand, type SalesTally } from "./tablas.ts";

export interface StandSales extends SalesTally {
  id: string;
  name: string;
  logoUrl: string | null;
  /** La cuenta del stand y dónde la ve cualquiera. Null si todavía no cobró nunca. */
  account: { address: string; url: string } | null;
}

export interface EventSales extends SalesTally {
  /** Los stands que vendieron, el que más vendió primero. */
  stands: StandSales[];
}

/** Null: el evento no tiene stands, o en esta edición no cobran. Ahí el panel no dice nada. */
export async function eventSales(event: Pick<EventRecord, "id">): Promise<EventSales | null> {
  if (!(await chargesEnabled())) return null;
  const stands = await listStands(event.id);
  if (stands.length === 0) return null;
  await settleStuck({ eventId: event.id });
  const sold = await salesByStand(event.id);
  const rows = await Promise.all(
    stands.flatMap((stand) => {
      const sales = sold.get(stand.id);
      if (!sales) return [];
      return [getStandAccount(stand.id).then((account): StandSales => ({
        id: stand.id,
        name: stand.name,
        logoUrl: stand.logoUrl,
        ...sales,
        account: account ? { address: account.publicKey, url: explorerUrl(reportNetwork(), "account", account.publicKey) } : null,
      }))];
    }),
  );
  rows.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name, "es"));
  return { count: rows.reduce((n, r) => n + r.count, 0), cents: rows.reduce((n, r) => n + r.cents, 0), stands: rows };
}

/** Lo único que ve quien auspicia: cuánto se vendió entre todos los stands. Null si no se vendió nada. */
export async function salesTotal(eventId: string): Promise<SalesTally | null> {
  if (!(await chargesEnabled())) return null;
  const sold = [...(await salesByStand(eventId)).values()];
  return sold.length === 0 ? null : { count: sold.reduce((n, s) => n + s.count, 0), cents: sold.reduce((n, s) => n + s.cents, 0) };
}

/** El día y la hora en la zona del evento, como los ordena una planilla: "2026-12-27" y "16:42:10". */
function localParts(iso: string, timeZone: string): { day: string; time: string } {
  const [day = "", time = ""] = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" }).format(new Date(iso)).split(" ");
  return { day, time };
}

/** La planilla del stand: una fila por venta, en el orden en que pasaron. El monto, con el decimal que entiende cada idioma. */
export async function buildSalesCsv(stand: Stand, event: Pick<EventRecord, "timezone">, lang: Lang): Promise<string> {
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const header = ["dia", "hora", "que", "monto", "comprobante"].map((k) => t(`cobros.planilla.${k}`));
  const rows = (await listSales(stand.id)).map(toSale).reverse().map((sale) => {
    const { day, time } = localParts(sale.at, event.timezone);
    const what = sale.items.map((item) => (item.name === null ? t("cobros.suelto") : t("cobros.linea", { n: item.qty, nombre: item.name }))).join(", ");
    return [day, time, what, moneyText(lang, sale.cents), sale.url];
  });
  return `\ufeff${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
