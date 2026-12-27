"use client";
// En el celular, la barra del navegador se pinta del color del cielo de la escena: así el mundo del evento llega de borde a borde.
import { useEffect } from "react";

/** Un color para el sistema en claro y otro para el sistema en oscuro (layout.tsx los declara aparte). */
export function BrowserTint({ day, night }: { day: string; night: string }) {
  useEffect(() => {
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map(({ content }) => content);
    for (const meta of metas) meta.content = meta.media.includes("dark") ? night : day;
    return () => metas.forEach((meta, i) => (meta.content = before[i]!));
  }, [day, night]);
  return null;
}
