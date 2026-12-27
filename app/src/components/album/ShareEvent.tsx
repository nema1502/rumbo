"use client";
// Copiar el enlace de un evento que armás, en la esquina de su figurita: sin abrir el panel ni acordarse de la dirección.
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

export function ShareEvent({ slug, name }: { slug: string; name: string }) {
  const t = useT();
  return (
    <BotonCopiar
      className="share-event"
      texto={() => `${window.location.origin}/e/${encodeURIComponent(slug)}`}
      etiqueta={<Icon name="link" />}
      listo={
        <>
          <Icon name="check" />
          <span className="oculto-visual">{t("panel.puestos.copiado")}</span>
        </>
      }
      aria-label={t("panel.cuenta.copiarEnlaceDe", { evento: name })}
    />
  );
}
