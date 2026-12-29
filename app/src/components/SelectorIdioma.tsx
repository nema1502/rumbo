"use client";
// Cambia el idioma con ?lang=es|en en la misma página. Es un enlace común, no un Link de Next,
// a propósito: con una navegación completa el layout vuelve a leer el idioma y la cookie queda puesta. Lo que va después del # se
// suma al tocar, porque el servidor no lo ve: ahí viaja la ficha de /confirmar.
import { usePathname, useSearchParams } from "next/navigation";
import { useLang, useT } from "@/i18n/client.tsx";
import { LANG_QUERY } from "@/i18n/types.ts";
import { otherLang } from "@/i18n/format.ts";

export function SelectorIdioma() {
  const lang = useLang();
  const t = useT();
  const pathname = usePathname();
  const params = useSearchParams();
  const next = new URLSearchParams(params.toString());
  next.set(LANG_QUERY, otherLang(lang));
  return (
    <a
      className="boton-icono"
      href={`${pathname}?${next.toString()}`}
      onClick={(event) => {
        event.currentTarget.hash = window.location.hash;
      }}
      aria-label={t("nav.idiomaAria")}
      hrefLang={otherLang(lang)}
    >
      {t("nav.idioma")}
    </a>
  );
}
