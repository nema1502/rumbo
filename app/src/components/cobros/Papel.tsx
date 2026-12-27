// Las piezas de papel que comparten los dos celulares: la pegatina de cada cosa, el monto en grande con su moneda, y el
// sello que cae cuando entra el pago. No deciden nada ni guardan estado.
import type { CSSProperties } from "react";
import { formatDate, type Lang, type T } from "@/i18n/index.ts";
import { moneyText } from "@/lib/cobros/monto.ts";
import type { ChargeItem } from "@/lib/cobros/reglas.ts";
import "./pegatinas.css";

/** "12,50 dólares de prueba": nunca un número sin decir de qué. */
export const montoEscrito = (t: T, lang: Lang, cents: number): string => (cents === 100 ? t("cobros.monto.uno") : t("cobros.monto", { monto: moneyText(lang, cents) }));
export const ventasEscritas = (t: T, n: number): string => (n === 1 ? t("cobros.ventas.uno") : t("cobros.ventas", { n }));

/** "2 Sticker"; un monto escrito a mano no lleva cuántos. */
export const lineaEscrita = (t: T, item: Pick<ChargeItem, "name" | "qty">): string => (item.name === null ? t("cobros.suelto") : t("cobros.linea", { n: item.qty, nombre: item.name }));

/** Por qué no se pudo, dicho para quien atiende el stand. Un código sin su texto es "no salió". */
export function errorEscrito(t: T, error: string): string {
  const key = `cobros.error.${error}`;
  const text = t(key);
  return text === key ? t("cobros.error.red") : text;
}

/** El número enorme, con su moneda debajo. `escrito` es lo que se está tocando en el teclado ("12,"). */
export function Monto({ t, lang, cents, escrito, className = "" }: { t: T; lang: Lang; cents: number; escrito?: string; className?: string }) {
  const numero = escrito ?? moneyText(lang, cents);
  return (
    <p className={`monto${numero.length > 5 ? " monto-largo" : ""} ${className}`}>
      <span className="monto-numero">{numero}</span>
      <span className="monto-moneda">{t(cents === 100 ? "cobros.moneda.uno" : "cobros.moneda")}</span>
    </p>
  );
}

/** Lo que se ve adentro de una pegatina, sea un botón de la mesa o una línea de la cuenta. */
export function CaraPegatina({ nombre, precio, van }: { nombre: string; precio: string; van?: number }) {
  return (
    <>
      <span className="pegatina-nombre">{nombre}</span>
      <span className="pegatina-precio">{precio}</span>
      {van !== undefined && van > 0 && (
        <span className="pegatina-van" key={van} aria-hidden="true">
          {van}
        </span>
      )}
    </>
  );
}

/** Lo que se lleva, con las mismas pegatinas y los mismos colores que la mesa del stand. */
export function LoQueSeLleva({ items, t, lang }: { items: readonly ChargeItem[]; t: T; lang: Lang }) {
  return (
    <ul className="se-lleva">
      {items.map((item, i) => (
        <li key={i} className="pegatina" data-tono={item.name === null ? "suelto" : (item.tone ?? 0)} style={{ "--orden": i } as CSSProperties}>
          <CaraPegatina nombre={item.name ?? t("cobros.suelto")} precio={moneyText(lang, item.cents)} van={item.qty > 1 ? item.qty : undefined} />
          {item.qty > 1 && <span className="oculto-visual">{lineaEscrita(t, item)}</span>}
        </li>
      ))}
    </ul>
  );
}

/** El sello de goma, con el día y la hora en que entró. La tinta gastada sale de un filtro: no baja ninguna imagen. */
export function Sello({ t, lang, at, timezone, cae }: { t: T; lang: Lang; at: string; timezone: string; cae: boolean }) {
  const cuando = formatDate(lang, at, timezone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className={`sello${cae ? " sello-cae" : ""}`} role="img" aria-label={`${t("cobros.pagado")}, ${cuando}`}>
      <svg viewBox="0 0 270 126" aria-hidden="true">
        <defs>
          <filter id="tinta" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.32" numOctaves="3" seed="11" result="grano" />
            <feColorMatrix in="grano" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.4" result="gastado" />
            <feComposite in="SourceGraphic" in2="gastado" operator="in" />
          </filter>
        </defs>
        <g filter="url(#tinta)" fill="currentColor">
          <path fillRule="evenodd" d="M22 4h226a18 18 0 0 1 18 18v82a18 18 0 0 1-18 18H22A18 18 0 0 1 4 104V22A18 18 0 0 1 22 4zm2 8a12 12 0 0 0-12 12v78a12 12 0 0 0 12 12h222a12 12 0 0 0 12-12V24a12 12 0 0 0-12-12z" />
          <text x="135" y="69" textAnchor="middle" style={{ font: "800 62px var(--display)", letterSpacing: "-0.035em" }}>
            {t("cobros.pagado")}
          </text>
          <text x="135" y="104" textAnchor="middle" style={{ font: "700 19px var(--texto)" }}>
            {cuando}
          </text>
        </g>
      </svg>
    </div>
  );
}
