"use client";
// En el celular, la barra del navegador se pinta del color del cielo de la escena: así el mundo del evento llega de borde a borde. Si
// en la página hay más de una (la credencial y, abajo, su votación), pinta la que está tocando esa barra.
import { useEffect, useRef } from "react";

/** Un color para el sistema en claro y otro para el sistema en oscuro (layout.tsx los declara aparte). */
export function BrowserTint({ day, night }: { day: string; night: string }) {
  const marker = useRef<HTMLElement>(null);
  useEffect(() => {
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map(({ content }) => content);
    const paint = () => metas.forEach((meta) => (meta.content = meta.media.includes("dark") ? night : day));
    // De la pantalla se mira solo el borde de arriba, un píxel más adentro: así la que justo terminó de salir ya no cuenta.
    const edge = new IntersectionObserver(([scene]) => scene!.isIntersecting && paint(), { rootMargin: "-1px 0px -99% 0px" });
    edge.observe(marker.current!.parentElement!);
    return () => {
      edge.disconnect();
      metas.forEach((meta, i) => (meta.content = before[i]!));
    };
  }, [day, night]);
  return <i hidden ref={marker} />;
}
