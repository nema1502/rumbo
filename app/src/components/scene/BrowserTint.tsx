"use client";
// En el celular, las barras del navegador se pintan del color del cielo de la escena: así el mundo del evento llega de borde a borde. Si
// en la página hay más de una (la credencial y, abajo, su votación), pinta la que está tocando la barra de arriba. Desde iOS 26 Safari ya
// no mira theme-color en una pestaña: pinta con el fondo de la página, así que va en los dos.
import { useEffect, useRef } from "react";

/** Las escenas que están tocando esa barra, en el orden en que llegaron. Pinta la última y, cuando se va, vuelve la de atrás. */
const touching = new Map<Element, () => string>();
const paintPage = () => void (document.body.style.backgroundColor = [...touching.values()].at(-1)?.() ?? "");

const isDark = (): boolean => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

/** Un color para el sistema en claro y otro para el sistema en oscuro (layout.tsx los declara aparte). */
export function BrowserTint({ day, night }: { day: string; night: string }) {
  const marker = useRef<HTMLElement>(null);
  useEffect(() => {
    const scene = marker.current!.parentElement!;
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map(({ content }) => content);
    const leave = () => void (touching.delete(scene) && paintPage());
    const arrive = () => {
      metas.forEach((meta) => (meta.content = meta.media.includes("dark") ? night : day));
      touching.delete(scene);
      touching.set(scene, () => (isDark() ? night : day));
      paintPage();
    };
    // De la pantalla se mira solo el borde de arriba, un píxel más adentro: así la que justo terminó de salir ya no cuenta.
    const edge = new IntersectionObserver(([seen]) => (seen!.isIntersecting ? arrive() : leave()), { rootMargin: "-1px 0px -99% 0px" });
    edge.observe(scene);
    // La que ya está arriba pinta en el acto: esperando al observador, al cambiar de luz se veía un parpadeo.
    const { top, bottom } = scene.getBoundingClientRect();
    if (top <= 1 && bottom > 1) arrive();
    return () => {
      edge.disconnect();
      metas.forEach((meta, i) => (meta.content = before[i]!));
      leave();
    };
  }, [day, night]);
  return <i hidden ref={marker} />;
}
