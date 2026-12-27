"use client";
// La marca: la brújula junto al nombre (docs/marca.md). El anillo y la aguja de atrás toman el
// color del texto; la punta siempre es naranja.
import { usePathname } from "next/navigation";
import type { SVGProps } from "react";
import { esEscaner } from "@/components/escaner/ruta.ts";

export function LogoRumbo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
      <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="4" opacity=".75" />
      <g transform="rotate(35 32 32)">
        <path d="M32 4 L41 32 L32 28 L23 32 Z" fill="var(--marca-punta)" />
        <path d="M32 60 L23 32 L32 36 L41 32 Z" fill="currentColor" opacity=".85" />
      </g>
      <circle cx="32" cy="32" r="4" fill="none" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

/**
 * El enlace de la cabecera: la brújula y "Rumbo", de vuelta al inicio. En el escáner va sola, sin enlace. Es un enlace
 * común y no un Link de Next: el inicio es la landing, un HTML aparte (next.config.ts), y no una página de la app.
 */
export function Marca({ etiqueta }: { etiqueta: string }) {
  if (esEscaner(usePathname())) {
    return (
      <span className="marca">
        <LogoRumbo />
        Rumbo
      </span>
    );
  }
  return (
    <a className="marca" href="/" aria-label={etiqueta}>
      <LogoRumbo />
      Rumbo
    </a>
  );
}
