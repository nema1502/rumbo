// Los carteles que van pegados a la isla ("Puerta 149"). Son texto de la página, no del dibujo: se leen nítidos, siguen el
// tema y los alcanza un lector de pantalla. Acá solo se los mueve: si dos se pisan, el de atrás sube; el que se corta contra un
// borde de la pantalla entra entero, y el que cae atrás de un panel se apaga antes de que lo corten.
import type { Rect } from "../../types.ts";
import { clamp } from "../kit/math.ts";

/** Un punto de la pantalla, en píxeles. El cartel se apoya ahí con su borde de abajo. */
export interface Anchor {
  x: number;
  y: number;
  visible: boolean;
  /** Cuánto se ve, de 0 a 1, si no es entero. */
  shine?: number;
}

/** Los de arriba de un lugar crecen hacia arriba, y los de una columna, hacia abajo. Uno suelto no se acomoda con los demás. */
export type LabelKind = "above" | "below" | "alone";

interface Label {
  element: HTMLElement;
  anchor: () => Anchor;
  kind: LabelKind;
  /** La altura que se ve. Va detrás de la que le toca, para que no pegue saltos. */
  shownY: number | null;
}

const GAP = 5;
/** Lo que queda entre un cartel y el borde de la pantalla. */
const EDGE = 8;
const CATCH_UP = 0.35;

export class Labels {
  private readonly labels = new Map<string, Label>();
  private panels: readonly Rect[] = [];
  private screen = { width: Infinity, height: Infinity };

  resize(width: number, height: number): void {
    this.screen = { width, height };
  }

  /** Lo que hay encima de la isla. */
  setPanels(panels: readonly Rect[]): void {
    this.panels = panels;
  }

  /** Pega un elemento a un punto que se mueve. Con null lo suelta. */
  pin(key: string, element: HTMLElement | null, anchor: () => Anchor, kind: LabelKind = "above"): void {
    if (!element) return this.release(key);
    this.labels.set(key, { element, anchor, kind, shownY: null });
    // El saludo aparece ya en su lugar: hasta el próximo cuadro estaría en la esquina.
    if (kind === "alone") element.style.opacity = "0";
  }

  /** Lo devuelve como estaba: si el motor se va, el cartel vuelve a su caja en el dibujo. */
  private release(key: string): void {
    const label = this.labels.get(key);
    if (!label) return;
    label.element.style.removeProperty("transform");
    label.element.style.removeProperty("opacity");
    this.labels.delete(key);
  }

  step(still: boolean): void {
    const placed = [...this.labels.values()].map((label) => ({
      label,
      ...label.anchor(),
      width: label.element.offsetWidth,
      height: label.element.offsetHeight,
    }));
    const ofPlaces = placed.filter(({ label, visible }) => visible && label.kind === "above");
    spread(ofPlaces);
    keepInside(ofPlaces, this.screen);
    stagger(placed.filter(({ label, visible }) => visible && label.kind === "below"));
    for (const { label, visible, shine = 1, ...box } of placed) {
      const { x, y } = box;
      const isBelow = label.kind === "below";
      const isJumpy = label.kind !== "alone" && !still && label.shownY !== null;
      label.shownY = isJumpy ? label.shownY! + (y - label.shownY!) * CATCH_UP : y;
      label.element.style.opacity = String(visible && !this.isCovered(box, isBelow) ? shine : 0);
      const lift = isBelow ? "0" : "-100%";
      label.element.style.transform = `translate(${x.toFixed(1)}px, ${label.shownY.toFixed(1)}px) translate(-50%, ${lift})`;
    }
  }

  private isCovered({ x, y, width, height }: Omit<Box, "visible">, below: boolean): boolean {
    const top = below ? y : y - height;
    return this.panels.some((panel) => {
      const sideways = x + width / 2 > panel.x && x - width / 2 < panel.x + panel.width;
      return sideways && top + height > panel.y && top < panel.y + panel.height;
    });
  }
}

interface Box extends Anchor {
  width: number;
  height: number;
}

/** Empieza por el de más adelante, que está más abajo en la pantalla: los demás suben hasta que entran. */
function spread(boxes: Box[]): void {
  boxes.sort((a, b) => b.y - a.y);
  boxes.forEach((box, i) => {
    const inFront = boxes.slice(0, i);
    // Al correrse puede pisar a otro: se vuelve a mirar unas veces.
    for (let tries = 0; tries < 3; tries++) {
      for (const other of inFront) if (overlap(box, other)) box.y = other.y - other.height - GAP;
    }
  });
}

/** El que se corta contra un borde se corre hasta entrar, si su lugar está a la vista. Donde ya hay otro, se apaga. */
function keepInside(boxes: Box[], { width, height }: { width: number; height: number }): void {
  for (const box of boxes) {
    const isInSight = box.x > 0 && box.x < width && box.y > -box.height && box.y - box.height < height;
    const x = clamp(box.x, EDGE + box.width / 2, width - EDGE - box.width / 2);
    const y = Math.max(box.y, EDGE + box.height);
    if (x === box.x && y === box.y) continue;
    Object.assign(box, { x, y });
    box.visible = isInSight && !boxes.some((other) => other !== box && other.visible && overlap(box, other));
  }
}

/** Los de las columnas van en fila. Si no entran uno al lado del otro, uno sí y uno no bajan un renglón. */
function stagger(boxes: Box[]): void {
  boxes.sort((a, b) => a.x - b.x);
  const isTight = boxes.some((box, i) => i > 0 && box.x - boxes[i - 1]!.x < (box.width + boxes[i - 1]!.width) / 2 + GAP);
  if (!isTight) return;
  const drop = Math.max(...boxes.map(({ height }) => height)) + GAP;
  boxes.forEach((box, i) => {
    if (i % 2 === 1) box.y += drop;
  });
}

function overlap(a: Box, b: Box): boolean {
  const sideways = Math.abs(a.x - b.x) < (a.width + b.width) / 2 + GAP;
  return sideways && a.y > b.y - b.height - GAP && a.y - a.height < b.y + GAP;
}
