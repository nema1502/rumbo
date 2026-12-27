// El hueco que dejan los paneles. La hoja de estilos decide dónde va cada cosa en cada tamaño de pantalla; acá solo se mide
// lo que sobró, para encuadrar la isla ahí.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Rect } from "@/world/types.ts";

const same = (a: Rect | undefined, b: Rect): boolean => a !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** `frame` va en píxeles, contados desde la pantalla que contiene al hueco. Falta hasta que se midió. */
export function useHole(): { hole: RefObject<HTMLDivElement | null>; frame: Rect | undefined } {
  const hole = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Rect>();
  useLayoutEffect(() => {
    const element = hole.current;
    if (!element) return;
    const measure = () => {
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = element;
      setFrame((before) => (same(before, { x, y, width, height }) ? before : { x, y, width, height }));
    };
    measure();
    // El hueco puede moverse sin cambiar de tamaño: se mira también la pantalla que lo contiene.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.offsetParent) observer.observe(element.offsetParent);
    return () => observer.disconnect();
  }, []);
  return { hole, frame };
}
