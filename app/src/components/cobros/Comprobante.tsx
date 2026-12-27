"use client";
// El comprobante de quien pagó: el ticket con sus pegatinas y el sello, sobre el mismo verde que ve el stand. Es suyo: se
// vuelve a abrir leyendo el QR o con el enlace, mientras su credencial esté en este celular.
import { useLang, useT } from "@/i18n/client.tsx";
import type { Receipt } from "@/server/cobros/pagar.ts";
import { LoQueSeLleva, Monto, Sello, montoEscrito } from "./Papel.tsx";

export function Comprobante({ recibo, recien, credencial }: { recibo: Receipt; recien: boolean; credencial: string | null }) {
  const t = useT();
  const lang = useLang();
  return (
    <section className={`recibo${recien ? " recibo-recien" : ""}`} aria-label={t("cobros.comprobante")}>
      <div className="inunda" aria-hidden="true" />
      <div className="ticket-sombra recibo-ticket">
        <div className={`ticket${recien ? " golpe" : ""}`}>
          <p className="chico">{recibo.event.name}</p>
          <h1>{recibo.stand.name}</h1>
          <LoQueSeLleva items={recibo.items} t={t} lang={lang} />
          <div className="recibo-total">
            <Monto t={t} lang={lang} cents={recibo.cents} />
          </div>
          <Sello t={t} lang={lang} at={recibo.paidAt} timezone={recibo.event.timezone} cae={recien} />
        </div>
      </div>
      <div className="recibo-pie">
        {recibo.balance !== null && <p>{t("cobros.comprobante.queda", { monto: montoEscrito(t, lang, recibo.balance) })}</p>}
        {credencial && (
          <a className="boton recibo-credencial" href={credencial}>
            {t("cobros.comprobante.credencial")}
          </a>
        )}
        <a className="enlace recibo-ver" href={recibo.url} target="_blank" rel="noopener noreferrer">
          {t("cobros.comprobante.ver")}
        </a>
      </div>
    </section>
  );
}
