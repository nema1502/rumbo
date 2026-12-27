"use client";
// El teclado grande: doce teclas para el pulgar. También anda el teclado de una computadora.
import { useEffect, useRef } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { decimalMark, press, type Key } from "@/lib/cobros/monto.ts";

const KEYS: readonly Key[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];

interface Props {
  escrito: string;
  alEscribir: (escrito: string) => void;
  /** Hasta cuánto se puede escribir, en centavos. */
  max: number;
  alConfirmar?: () => void;
}

export function Teclado({ escrito, alEscribir, max, alConfirmar }: Props) {
  const t = useT();
  const lang = useLang();
  const teclas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const alTocar = (event: KeyboardEvent) => {
      // Si se está escribiendo un nombre, las teclas son de ese texto. Con el QR en pantalla, no son de nadie.
      if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
      const encima = document.querySelector("dialog[open]");
      if (encima && !encima.contains(teclas.current)) return;
      const key = event.key === "Backspace" ? "back" : event.key === "," ? "." : event.key;
      if ((KEYS as readonly string[]).includes(key)) alEscribir(press(escrito, key as Key, max));
      else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) alConfirmar?.();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", alTocar);
    return () => window.removeEventListener("keydown", alTocar);
  }, [escrito, alEscribir, max, alConfirmar]);

  return (
    <div ref={teclas} className="teclado">
      {KEYS.map((key) => (
        <button key={key} type="button" className="tecla" aria-label={key === "back" ? t("cobros.tecla.borrar") : key === "." ? t("cobros.tecla.coma") : undefined} onClick={() => alEscribir(press(escrito, key, max))}>
          {key === "back" ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12.5 9.5l5 5m0-5l-5 5" />
            </svg>
          ) : key === "." ? (
            decimalMark(lang)
          ) : (
            key
          )}
        </button>
      ))}
    </div>
  );
}
