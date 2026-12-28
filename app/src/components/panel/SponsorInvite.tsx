"use client";
// El enlace para que la plata la ponga quien auspicia, desde su celular: se manda por WhatsApp o se copia, y se corta mientras no haya
// depositado. Lo toma el primer celular que pone la plata, y desde ahí solo esa persona autoriza los celulares de la puerta.
import type { MouseEvent } from "react";
import { Boton } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { whatsappHref } from "@/lib/whatsapp.ts";
import type { SponsorshipState } from "@/server/presencia/pozo-evento.ts";
import { BotonCopiar } from "./BotonCopiar.tsx";

/** El servidor no sabe desde qué dirección se abrió el panel; el navegador sí. */
const whole = (path: string): string => new URL(path, window.location.origin).toString();

/** Copiar el enlace de quien auspicia. Con la plata puesta sigue siendo su manera de volver a su lugar. */
export function SponsorLink({ path, label }: { path: string; label: string }) {
  const t = useT();
  return <BotonCopiar texto={() => whole(path)} etiqueta={label} listo={t("panel.puestos.copiado")} />;
}

interface SponsorInviteProps {
  invite: NonNullable<SponsorshipState["invite"]>;
  terms: NonNullable<SponsorshipState["terms"]>;
  /** El nombre del evento: sale en el mensaje. */
  event: string;
  isCancelling: boolean;
  onCancel: () => void;
}

export function SponsorInvite({ invite: { path, taken }, terms: { perPerson, maxPeople }, event, isCancelling, onCancel }: SponsorInviteProps) {
  const t = useT();
  const lang = useLang();
  const amounts = { monto: formatAmount(lang, perPerson), maximo: formatAmount(lang, maxPeople), total: formatAmount(lang, perPerson * maxPeople) };
  // El mensaje se escribe al tocar, y a quién mandárselo se elige en WhatsApp.
  const write = ({ currentTarget }: MouseEvent<HTMLAnchorElement>) => {
    currentTarget.href = whatsappHref(t("panel.auspicio.enlace.mensaje", { evento: event, ...amounts, enlace: whole(path) }));
  };
  return (
    <section className="auspicio-invitacion">
      <h3>{t("panel.auspicio.enlace.titulo")}</h3>
      <p>{t("panel.auspicio.enlace.trato", amounts)}</p>
      <div className="auspicio-acciones">
        <a className="boton boton-primario boton-chico" href={path} target="_blank" rel="noopener noreferrer" onClick={write}>
          {t("panel.pase.whatsapp")}
        </a>
        <SponsorLink path={path} label={t("panel.compartir.copiar")} />
        <Boton variante="secundario" className="boton-chico" onClick={onCancel} disabled={isCancelling} aria-busy={isCancelling || undefined}>
          {t("panel.auspicio.enlace.cortar")}
        </Boton>
      </div>
      <p className="chico" role="status">
        {t(taken ? "panel.auspicio.enlace.tomado" : "panel.auspicio.enlace.espera")}
      </p>
    </section>
  );
}
