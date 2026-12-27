"use client";
// Lo que vendieron los stands, para quien organiza: el total en grande y cada stand con lo suyo. Aparece con la primera
// venta y se pone al día solo. Nunca quién compró.
import { useEffect, useState, type CSSProperties } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { moneyText } from "@/lib/cobros/monto.ts";
import type { EventSales } from "@/server/cobros/ventas.ts";
import { Monto, montoEscrito, ventasEscritas } from "./Papel.tsx";
import "./entrada.css";

const REFRESCO_MS = 15_000;

export function VentasStands({ slug, initial }: { slug: string; initial: EventSales }) {
  const t = useT();
  const lang = useLang();
  const [ventas, setVentas] = useState(initial);

  useEffect(() => {
    const traer = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/admin/${encodeURIComponent(slug)}/ventas`, { cache: "no-store" });
        const { sales } = res.ok ? ((await res.json()) as { sales: EventSales | null }) : { sales: null };
        if (sales) setVentas(sales);
      } catch {
        /* sin conexión: el panel ya lo avisa */
      }
    };
    const timer = setInterval(() => void traer(), REFRESCO_MS);
    return () => clearInterval(timer);
  }, [slug]);

  if (ventas.count === 0) return null;
  const mayor = ventas.stands[0]?.cents ?? 1;
  return (
    <section className="tarjeta ventas-stands">
      <h2>{t("cobros.panel.titulo")}</h2>
      <div className="ventas-stands-total">
        <Monto t={t} lang={lang} cents={ventas.cents} />
        <p>{t("cobros.panel.total", { ventas: ventasEscritas(t, ventas.count) })}</p>
      </div>
      <ul>
        {ventas.stands.map((stand) => (
          <li key={stand.id} style={{ "--parte": stand.cents / mayor } as CSSProperties}>
            <span className="ventas-stands-nombre">{stand.name}</span>
            <span className="ventas-stands-cuantas">{ventasEscritas(t, stand.count)}</span>
            {stand.account ? (
              <a href={stand.account.url} target="_blank" rel="noopener noreferrer" aria-label={`${montoEscrito(t, lang, stand.cents)}. ${t("cobros.panel.cuenta", { stand: stand.name })}`}>
                {moneyText(lang, stand.cents)}
              </a>
            ) : (
              <strong>{moneyText(lang, stand.cents)}</strong>
            )}
          </li>
        ))}
      </ul>
      <p className="chico">{t("cobros.panel.nota")}</p>
    </section>
  );
}
