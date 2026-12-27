"use client";
// Lo de la cabecera y el pie de la app que en el escáner no va: el idioma y el tema (que recargan la página) y el
// enlace al código. Una voluntaria con la fila adelante los toca sin querer, y sin señal la página nueva no abre.
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { esEscaner } from "./ruta.ts";

export function FueraDelEscaner({ children }: { children: ReactNode }) {
  return esEscaner(usePathname()) ? null : children;
}
