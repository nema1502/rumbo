"use client";
// Abre el diálogo de impresión del navegador, que también guarda en PDF. La hoja de impresión del informe está en
// components/report/report-print.css.
import type { ComponentProps } from "react";
import { Boton } from "@/components/ui.tsx";

export function BotonImprimir(props: Omit<ComponentProps<typeof Boton>, "onClick">) {
  return <Boton {...props} onClick={() => window.print()} />;
}
