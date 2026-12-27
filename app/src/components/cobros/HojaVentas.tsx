"use client";
// Lo que vendió el stand: hoy en grande, cada venta con su hora, y la planilla. Nunca quién compró.
import { useEffect, useRef } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate, sameDay } from "@/i18n/index.ts";
import { moneyText } from "@/lib/cobros/monto.ts";
import type { Till } from "@/server/cobros/caja.ts";
import { Monto, lineaEscrita, montoEscrito, ventasEscritas } from "./Papel.tsx";

export function HojaVentas({ codigo, caja, alCerrar }: { codigo: string; caja: Till; alCerrar: () => void }) {
  const t = useT();
  const lang = useLang();
  const hoja = useRef<HTMLDialogElement>(null);
  const { timezone } = caja.event;
  useEffect(() => hoja.current?.showModal(), []);

  return (
    <dialog ref={hoja} className="hoja hoja-ventas" aria-label={t("cobros.vendido.titulo")} onCancel={alCerrar} onClick={(e) => e.target === hoja.current && alCerrar()}>
      <div className="hoja-papel">
        <button type="button" className="hoja-cerrar" aria-label={t("cobros.producto.cerrar")} onClick={alCerrar}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <h2>{t("cobros.vendido.titulo")}</h2>
        {caja.all.count === 0 ? (
          <p className="hoja-vacia">{t("cobros.vendido.vacio")}</p>
        ) : (
          <>
            <Monto t={t} lang={lang} cents={caja.today.cents} />
            <p className="hoja-cuantas">{t("cobros.panel.total", { ventas: ventasEscritas(t, caja.today.count) })}</p>
            {caja.all.count !== caja.today.count && <p className="hoja-cuantas">{t("cobros.vendido.evento", { ventas: ventasEscritas(t, caja.all.count), monto: montoEscrito(t, lang, caja.all.cents) })}</p>}
            <ol className="ventas">
              {caja.sales.map((sale) => {
                const hora = formatDate(lang, sale.at, timezone, { hour: "2-digit", minute: "2-digit", ...(sameDay(sale.at, new Date(), timezone) ? {} : { day: "numeric", month: "short" }) });
                return (
                  <li key={sale.code}>
                    <a href={sale.url} target="_blank" rel="noopener noreferrer" aria-label={t("cobros.vendido.ver", { hora })}>
                      <time dateTime={sale.at}>{hora}</time>
                      <span className="ventas-que">{sale.items.map((item) => lineaEscrita(t, item)).join(", ")}</span>
                      <strong>{moneyText(lang, sale.cents)}</strong>
                    </a>
                  </li>
                );
              })}
            </ol>
            <a className="boton boton-secundario" href={`/api/stand/${encodeURIComponent(codigo)}/caja/csv?lang=${lang}`} download>
              {t("cobros.vendido.bajar")}
            </a>
          </>
        )}
        <p className="hoja-nota">
          {t("cobros.vendido.guarda")}{" "}
          {caja.accountUrl && (
            <a href={caja.accountUrl} target="_blank" rel="noopener noreferrer">
              {t("cobros.vendido.cuenta")}
            </a>
          )}
        </p>
      </div>
    </dialog>
  );
}
