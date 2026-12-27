// El lugar que dejan los paneles. La hoja de estilos decide dónde va cada cosa en cada tamaño de pantalla; acá se mide lo que
// sobró, para encuadrar la isla ahí, y dónde quedó cada panel, para que ningún cartel de la isla asome cortado atrás de uno.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Rect } from "@/world/types.ts";

interface FreeSpace {
  stage: RefObject<HTMLDivElement | null>;
  hole: RefObject<HTMLDivElement | null>;
  /** El hueco, en píxeles contados desde la pantalla. Falta hasta que se midió. */
  frame?: Rect;
  /** Lo que lleva data-panel. */
  panels: readonly Rect[];
}

/** Dónde está un elemento adentro de otro, sin contar lo que se mueve mientras entra en escena. */
function placeIn(root: HTMLElement, element: HTMLElement): Rect {
  let [x, y] = [0, 0];
  for (let at: HTMLElement | null = element; at && at !== root; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}

const same = (a: Rect | undefined, b: Rect | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

export function useFreeSpace(): FreeSpace {
  const stage = useRef<HTMLDivElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<{ frame?: Rect; panels: readonly Rect[] }>({ panels: [] });
  const measure = useCallback(() => {
    const [root, gap] = [stage.current, hole.current];
    if (!root || !gap) return;
    const frame = placeIn(root, gap);
    const panels = [...root.querySelectorAll<HTMLElement>("[data-panel]")].map((panel) => placeIn(root, panel)).filter(({ width }) => width > 0);
    setSpace((before) => {
      const isSame = same(before.frame, frame) && before.panels.length === panels.length && panels.every((panel, i) => same(panel, before.panels[i]));
      return isSame ? before : { frame, panels };
    });
  }, []);
  // Un panel puede aparecer, irse o crecer con cada número: se mira después de cada cambio.
  useLayoutEffect(measure);
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage.current);
    // La letra de la app mide distinto que la del sistema.
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [measure]);
  return { stage, hole, ...space };
}
