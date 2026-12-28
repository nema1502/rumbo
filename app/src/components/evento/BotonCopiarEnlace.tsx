"use client";
// Copia un enlace de esta misma app con el origen de la página (https://rum.bo/p/...), armado al tocar:
// el servidor no sabe desde qué dirección se abrió la página, el navegador sí.
import type { ComponentPropsWithoutRef } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";

export function BotonCopiarEnlace({ href, ...rest }: { href: string } & Omit<ComponentPropsWithoutRef<typeof BotonCopiar>, "texto" | "chico">) {
  return <BotonCopiar texto={() => new URL(href, window.location.origin).toString()} chico={false} {...rest} />;
}
