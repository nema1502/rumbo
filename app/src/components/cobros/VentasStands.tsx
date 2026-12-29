"use client";
// Lo que vendieron los stands, para quien organiza: la feria en una fila, cada stand con su frasco, y el total en grande. Aparece con la
// primera venta y se pone al día solo. Nunca quién compró.
import { useEffect, useState } from "react";
import "@/components/scene/scene.css";
import { Why } from "@/components/scene/Why.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import type { EventSales } from "@/server/cobros/ventas.ts";
import { Booth } from "./booth/Booth.tsx";
import { Jar } from "./booth/Jar.tsx";
import { Price } from "./Price.tsx";
import "./entrada.css";
import { price, salesText, spokenMoney } from "./words.ts";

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
  return (
    <section className="dusk-card street" data-tone="dusk" data-light="night">
      <i className="scene-rings" />
      <header>
        <h2>{t("cobros.panel.titulo")}</h2>
        <p className="price-line">
          <Price cents={ventas.cents} />
          <small>{t("cobros.panel.total", { ventas: salesText(t, ventas.count) })}</small>
        </p>
      </header>
      <ul>
        {ventas.stands.map((stand) => {
          const spoken = `${stand.name}: ${salesText(t, stand.count)}, ${spokenMoney(t, lang, stand.cents)}`;
          const amount = <b data-dato>{price(lang, stand.cents)}</b>;
          return (
            <li key={stand.id}>
              <Booth name={stand.name} logoUrl={stand.logoUrl}>
                <span className="booth-jar">
                  <Jar count={stand.count} />
                </span>
              </Booth>
              {stand.account ? (
                <a href={stand.account.url} target="_blank" rel="noopener noreferrer" aria-label={`${spoken}. ${t("cobros.panel.cuenta", { stand: stand.name })}`}>
                  {amount}
                </a>
              ) : (
                <span aria-label={spoken}>{amount}</span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="dusk-truth">
        <span>{t("cobros.prueba")}</span>
        <Why title={t("cobros.panel.titulo")}>{t("cobros.panel.nota")}</Why>
      </div>
    </section>
  );
}
