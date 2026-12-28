"use client";
// Lo que llegó para firmar ya no es lo que muestra la pantalla: el celular no firma nada, y lo único que sirve es volver a mirar. Tocar otra
// vez el mismo botón fallaría siempre, y adentro de WhatsApp el de recargar no está a la vista.
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

export function Reload() {
  const t = useT();
  return <Boton onClick={() => window.location.reload()}>{t("auspicia.falla.recargar")}</Boton>;
}
