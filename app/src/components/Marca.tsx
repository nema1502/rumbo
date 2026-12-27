"use client";
// La marca de la cabecera: el logo (marca/LogoRumbo.tsx) junto al nombre, como dice docs/marca.md.
import { usePathname } from "next/navigation";
import { esEscaner } from "@/components/escaner/ruta.ts";
import { LogoRumbo } from "@/components/marca/LogoRumbo.tsx";

export { LogoRumbo };

/**
 * El enlace de la cabecera: el logo y "Rumbo", de vuelta al inicio. En el escáner va sola, sin enlace. Es un enlace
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
