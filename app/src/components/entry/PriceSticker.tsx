// El precio, pegado al botón como la etiqueta de una feria: que inscribirse es gratis se ve antes de leer nada.
import type { T } from "@/i18n/index.ts";
import "./entry.css";

/** `amount`: el monto ya escrito, o null si es gratis. */
export function PriceSticker({ t, amount }: { t: T; amount: string | null }) {
  if (amount === null) return <span className="price-sticker sello-cae">{t("pago.gratis")}</span>;
  return (
    <span className="price-sticker sello-cae">
      <b>{amount}</b> <small>{t("pago.usdcPrueba")}</small>
    </span>
  );
}
