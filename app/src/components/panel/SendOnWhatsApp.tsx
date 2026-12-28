"use client";
// Mandarle a alguien su credencial por WhatsApp, desde la lista del panel. El mensaje lleva el nombre entero: es lo que se mira para no
// mandarle a una Ana la credencial de otra.
import { useState } from "react";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { sendOnWhatsApp } from "@/lib/whatsapp.ts";

interface SendOnWhatsAppProps {
  name: string;
  event: string;
  /** Pide el enlace personal al servidor. */
  requestLink: () => Promise<string>;
}

export function SendOnWhatsApp({ name, event, requestLink }: SendOnWhatsAppProps) {
  const t = useT();
  const [state, setState] = useState<"asking" | "failed" | { href: string } | null>(null);
  /** Queda a la vista a quién ya se le mandó: la lista se recorre de a una persona. */
  const [wasSent, setWasSent] = useState(false);

  async function send() {
    if (state === "asking") return;
    setState("asking");
    const message = async () => {
      const link = await requestLink();
      // Desde acá el botón vuelve a andar: hay navegadores que no avisan cuando se cierra la hoja del sistema.
      setState(null);
      return t("panel.pase.whatsappMensaje", { nombre: name, evento: event, enlace: link });
    };
    try {
      const sending = await sendOnWhatsApp(message);
      if (sending === "sent") setWasSent(true);
      if (typeof sending === "object") setState(sending);
    } catch {
      setState("failed");
    }
  }

  if (state !== null && typeof state === "object") {
    return (
      <a className="boton boton-secundario boton-chico" href={state.href} target="_blank" rel="noopener noreferrer">
        {t("panel.pase.whatsappAbrir")}
      </a>
    );
  }
  const label = state === "failed" ? "panel.pase.whatsappError" : wasSent ? "panel.pase.whatsappOtra" : "panel.pase.whatsapp";
  // Mientras espera no se deshabilita: perdería el foco, y quien va con el teclado tendría que recorrer la lista de nuevo.
  return (
    <Boton variante="secundario" className="boton-chico" onClick={() => void send()} aria-disabled={state === "asking" || undefined} aria-label={state === "failed" ? undefined : `${t(label)}: ${name}`}>
      {t(label)}
    </Boton>
  );
}
