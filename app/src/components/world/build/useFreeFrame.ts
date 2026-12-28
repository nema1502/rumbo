"use client";
// El hueco que dejan los paneles, donde se acomoda la isla. Dónde queda y cuánto mide lo decide la hoja de estilos
// (.build-hole, en build.css): acá solo se lo mide, cada vez que cambia.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Rect } from "@/world/types.ts";

const isSame = (a: Rect | undefined, b: Rect): boolean => a?.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

export function useFreeFrame(): [RefObject<HTMLDivElement | null>, Rect | undefined] {
  const hole = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Rect>();
  useLayoutEffect(() => {
    const element = hole.current;
    if (!element) return;
    const measure = () => {
      const now = { x: element.offsetLeft, y: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight };
      setFrame((before) => (isSame(before, now) ? before : now));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [hole, frame];
}
