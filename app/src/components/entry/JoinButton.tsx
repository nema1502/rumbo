// El botón grande de la página de un evento, con su precio pegado encima. Agotada, o en la vista previa de un borrador, se ve apagado.
import { Boton } from "@/components/ui.tsx";
import { formatAmount, type T } from "@/i18n/index.ts";
import type { Lang } from "@/i18n/types.ts";
import type { TicketType } from "@/server/repo.ts";
import { MainLink } from "./MainLink.tsx";
import { PriceSticker } from "./PriceSticker.tsx";

interface JoinButtonProps {
  t: T;
  lang: Lang;
  ticket: TicketType;
  isSoldOut: boolean;
  /** Dónde se saca. Null: la vista previa de un borrador no lleva a ningún lado. */
  href: string | null;
}

export function JoinButton({ t, lang, ticket: { priceUsdc }, isSoldOut, href }: JoinButtonProps) {
  if (isSoldOut) return <Boton disabled>{t("evento.entrada.agotada")}</Boton>;
  const label = t(priceUsdc === 0 ? "escena.evento.sumarme" : "evento.entrada.comprar");
  return (
    <>
      <PriceSticker t={t} amount={priceUsdc === 0 ? null : formatAmount(lang, priceUsdc)} />
      {href ? <MainLink href={href}>{label}</MainLink> : <Boton disabled>{label}</Boton>}
    </>
  );
}
