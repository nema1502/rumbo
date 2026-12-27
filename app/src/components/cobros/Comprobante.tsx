"use client";
// El comprobante es una estampilla: su valor es lo que se pagó, el dibujo es quien compró con su bolsa delante del stand, y el matasellos
// dice cuándo entró. Va sobre el mismo verde que ve el stand. Es de quien pagó: se vuelve a abrir leyendo el QR o con el enlace, mientras
// su credencial esté en este celular.
import { useEffect, useRef, type CSSProperties } from "react";
import { eventColors } from "@/components/aura/event-colors.ts";
import { Person } from "@/components/aura/Person.tsx";
import { Scene, SceneMore } from "@/components/aura/Scene.tsx";
import { LogoRumbo } from "@/components/Marca.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import type { PhonePass } from "@/lib/cobros/este-celular.ts";
import type { Receipt } from "@/server/cobros/pagar.ts";
import type { WorldLook } from "@/world/types.ts";
import { Bag } from "./booth/Bag.tsx";
import { Booth } from "./booth/Booth.tsx";
import { Jar } from "./booth/Jar.tsx";
import { packedOf } from "./booth/packed.ts";
import { PaidSign } from "./booth/PaidSign.tsx";
import { Good } from "./goods/Good.tsx";
import { thingOf } from "./goods/things.ts";
import { Price } from "./Price.tsx";
import "./comprobante.css";
import { lineText, price } from "./words.ts";

interface Props {
  recibo: Receipt;
  /** Llegó recién, con el toque: el matasellos cae. Al volver a abrirlo ya está puesto. */
  recien: boolean;
  quien: PhonePass | null;
  look: WorldLook;
}

export function Comprobante({ recibo, recien, quien, look }: Props) {
  const t = useT();
  const lang = useLang();
  const { stand, event, items, cents, paidAt, url, balance } = recibo;
  const things = packedOf(items);
  const when = (options: Intl.DateTimeFormatOptions) => formatDate(lang, paidAt, event.timezone, options);
  const [day, time] = [when({ day: "numeric", month: "short" }), when({ hour: "2-digit", minute: "2-digit" })];
  // El botón que se tocó ya no está: quien usa un lector de pantalla se entera por acá.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (recien) title.current?.focus({ preventScroll: true });
  }, [recien]);

  return (
    <>
      <Scene
        className="receipt"
        tone="dawn"
        look={look}
        sky="#45e8b4"
        action={
          <>
            {quien && (
              <a className="boton receipt-pass" href={quien.href}>
                {t("cobros.comprobante.credencial")}
              </a>
            )}
            <div className="fair-note">
              <span>{t("cobros.prueba")}</span>
              <a className="fair-link" href={url} target="_blank" rel="noopener noreferrer">
                {t("cobros.comprobante.ver")}
              </a>
            </div>
          </>
        }
      >
        <h1 ref={title} tabIndex={-1} className="paid-title a-la-vista">
          <PaidSign /> {t("cobros.pagado")}
        </h1>
        <div className="stamp-table" data-new={recien || undefined}>
          <div className="stamp-pair">
          <article className="stamp" aria-label={t("cobros.comprobante")} style={eventColors(look) as CSSProperties}>
            <div className="stamp-picture">
              <Price cents={cents} />
              <Booth name={stand.name} logoUrl={stand.logoUrl} look={look} isGlad>
                <span className="fair-jar">
                  <Jar count={6} />
                </span>
              </Booth>
              <div className="stamp-buyer" data-light="day">
                <div className="flat lit" data-world={look.theme} data-accent={look.accent}>
                  <Person seed={quien?.name ?? ""} bare={!quien} pose="wave" />
                  <Bag things={things} />
                </div>
              </div>
            </div>
            <p className="stamp-where" data-dato>
              <LogoRumbo />
              <span>{event.name}</span>
            </p>
          </article>
          <svg className="postmark" viewBox="0 0 230 124" data-dato role="img" aria-label={`${t("cobros.pagado")}, ${day}, ${time}`}>
            <g fill="none" stroke="currentColor">
              <circle cx="62" cy="62" r="56" strokeWidth="5" />
              <circle cx="62" cy="62" r="47" strokeWidth="1.8" />
              <path d="M122 32q13-9 26 0t26 0 26 0 26 0M125 52q13-9 26 0t26 0 26 0 26 0M125 72q13-9 26 0t26 0 26 0 26 0M122 92q13-9 26 0t26 0 26 0 26 0" strokeWidth="4" strokeLinecap="round" />
            </g>
            <g fill="currentColor" textAnchor="middle">
              <text x="62" y="42" className="postmark-day">
                {day}
              </text>
              <text x="62" y="71" className="postmark-paid">
                {t("cobros.pagado")}
              </text>
              <text x="62" y="92" className="postmark-day">
                {time}
              </text>
            </g>
          </svg>
          </div>
        </div>
      </Scene>
      <SceneMore className="receipt-more">
        <h2 data-dato>{t("cobros.comprobante.de", { stand: stand.name, evento: event.name })}</h2>
        <ul className="receipt-lines">
          {items.map((item, i) => (
            <li key={i}>
              <GoodAlone item={item} look={look} />
              <strong data-dato>{lineText(t, item)}</strong>
              <b data-dato>{price(lang, item.cents * item.qty)}</b>
            </li>
          ))}
        </ul>
        {balance !== null && <p>{t("cobros.comprobante.queda", { monto: price(lang, balance) })}</p>}
      </SceneMore>
    </>
  );
}

/** Una cosa fuera del stand, con sus colores de día. */
const GoodAlone = ({ item, look }: { item: Receipt["items"][number]; look: WorldLook }) => (
  <span data-light="day">
    <span className="flat" data-world={look.theme} data-accent={look.accent}>
      <Good thing={thingOf(item.name)} paint={item.tone ?? 1} />
    </span>
  </span>
);
