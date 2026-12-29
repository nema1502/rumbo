"use client";
// Llevarse el enlace de un perfil: con el menú del celular o, donde no lo hay, copiándolo. Con Rumbo instalado no hay barra de direcciones
// de donde sacarlo.
import { useEffect, useState } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { hasShareSheet } from "@/lib/share-sheet.ts";

interface ShareProfileProps {
  /** La dirección del perfil, desde la raíz. */
  href: string;
  isMain?: boolean;
}

export function ShareProfile({ href, isMain = false }: ShareProfileProps) {
  const t = useT();
  const [hasSheet, setHasSheet] = useState(false);
  useEffect(() => setHasSheet(hasShareSheet()), []);
  const link = () => new URL(href, location.href).href;
  const variante = isMain ? "primario" : "secundario";
  if (!hasSheet) return <BotonCopiar chico={false} variante={variante} texto={link} etiqueta={t("evento.listo.copiar")} listo={t("evento.listo.copiado")} />;
  // Si cierra el menú sin mandar nada, no es un error
  return (
    <Boton variante={variante} onClick={() => void navigator.share({ url: link() }).catch(() => undefined)}>
      {t("pase.compartir")}
    </Boton>
  );
}
