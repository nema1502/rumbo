"use client";
// Mandarse la credencial a su propio chat de WhatsApp, para no perder el enlace al cerrar el navegador. No hay nada que esperar, así que
// es un enlace de los comunes, que en un celular abre la app: por la hoja de compartir quedaría a un toque de cualquier otra persona.
import type { MouseEvent } from "react";
import { useT } from "@/i18n/client.tsx";
import { whatsappHref } from "@/lib/whatsapp.ts";
import { Icon } from "@/world/icons.tsx";
import { ToolFace } from "./ToolFace.tsx";

export function ToMyWhatsApp({ href, event }: { href: string; event: string }) {
  const t = useT();
  // Se escribe al tocar: el servidor no sabe desde qué dirección se abrió la página, el navegador sí.
  const write = ({ currentTarget }: MouseEvent<HTMLAnchorElement>) => {
    currentTarget.href = whatsappHref(t("pase.whatsapp", { evento: event, enlace: new URL(href, window.location.origin).toString() }));
  };
  return (
    <a className="tool" href={href} target="_blank" rel="noopener noreferrer" onClick={write} title={t("evento.listo.texto")}>
      <ToolFace icon={<Icon name="whatsapp" />}>{t("pase.hoja.whatsapp")}</ToolFace>
    </a>
  );
}
