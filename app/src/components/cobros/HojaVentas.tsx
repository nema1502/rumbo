"use client";
// Lo que vendió el stand: el frasco con una moneda por venta, lo de hoy en grande y, al deslizar, venta por venta. Nunca quién compró.
import { useEffect, useRef } from "react";
import { Scene, SceneMore } from "@/components/scene/Scene.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { LogoRumbo } from "@/components/Marca.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate, sameDay } from "@/i18n/format.ts";
import type { Till } from "@/server/cobros/caja.ts";
import type { WorldLook } from "@/world/types.ts";
import { Icon } from "@/world/icons.tsx";
import { Jar } from "./booth/Jar.tsx";
import { Good } from "./goods/Good.tsx";
import { thingOf } from "./goods/things.ts";
import { Price } from "./Price.tsx";
import "./ventas.css";
import { lineText, price, salesText, spokenMoney } from "./words.ts";

export function HojaVentas({ codigo, caja, look, alCerrar }: { codigo: string; caja: Till; look: WorldLook; alCerrar: () => void }) {
  const t = useT();
  const lang = useLang();
  const ventana = useRef<HTMLDialogElement>(null);
  const { event, stand, today, all, sales, accountUrl } = caja;
  useEffect(() => ventana.current?.showModal(), []);
  /** Con close() el foco vuelve al frasco. */
  function cerrar() {
    ventana.current?.close();
    alCerrar();
  }

  return (
    <dialog ref={ventana} className="sales" aria-label={t("cobros.vendido.titulo")} onCancel={cerrar}>
      <Scene
        tone="dusk"
        look={look}
        action={
          all.count > 0 && (
            <>
              <a className="boton boton-primario" href={`/api/stand/${encodeURIComponent(codigo)}/caja/csv?lang=${lang}`} download>
                {t("cobros.vendido.bajar")}
              </a>
              <div className="fair-note">
                <span>{t("cobros.prueba")}</span>
                <Why title={t("cobros.prueba")}>{t("cobros.vendido.guarda")}</Why>
              </div>
            </>
          )
        }
      >
        <div className="scene-bar" data-named="">
          <span className="marca">
            <LogoRumbo />
          </span>
          <span className="scene-bar-event" data-dato>
            {stand.name}
          </span>
          <button type="button" className="scene-bar-aside round-button" aria-label={t("cobros.producto.cerrar")} onClick={cerrar}>
            <Icon name="close" />
          </button>
        </div>
        {all.count === 0 ? (
          <p className="sales-none">{t("cobros.vendido.vacio")}</p>
        ) : (
          <>
            <p className="price-line">
              <Price cents={today.cents} className="sales-price" />
              <small>{t("cobros.vendido.hoy", { ventas: salesText(t, today.count) })}</small>
            </p>
            {all.count !== today.count && <p className="sales-all">{t("cobros.vendido.evento", { ventas: salesText(t, all.count), monto: price(lang, all.cents) })}</p>}
          </>
        )}
        <div className="sales-jar lit" data-light="day">
          <div className="flat" data-world={look.theme} data-accent={look.accent}>
            <Jar count={all.count} />
          </div>
        </div>
      </Scene>
      {sales.length > 0 && (
        <SceneMore>
          <h2>{t("cobros.vendido.lista")}</h2>
          <ol className="sales-list">
            {sales.map((sale) => {
              const when = formatDate(lang, sale.at, event.timezone, { hour: "2-digit", minute: "2-digit", ...(sameDay(sale.at, new Date(), event.timezone) ? {} : { day: "numeric", month: "short" }) });
              const [first] = sale.items;
              return (
                <li key={sale.url}>
                  <a href={sale.url} target="_blank" rel="noopener noreferrer" aria-label={`${t("cobros.vendido.ver", { hora: when })}. ${spokenMoney(t, lang, sale.cents)}`}>
                    <Good thing={thingOf(first?.name ?? null)} paint={first?.tone ?? 1} />
                    <span data-dato>
                      <strong>{sale.items.map((item) => lineText(t, item)).join(", ")}</strong>
                      <time dateTime={sale.at}>{when}</time>
                    </span>
                    <b data-dato>{price(lang, sale.cents)}</b>
                  </a>
                </li>
              );
            })}
          </ol>
          {accountUrl && (
            <a className="enlace" href={accountUrl} target="_blank" rel="noopener noreferrer">
              {t("cobros.vendido.cuenta")}
            </a>
          )}
        </SceneMore>
      )}
    </dialog>
  );
}
