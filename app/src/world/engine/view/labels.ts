// Los carteles que van pegados a la isla ("Puerta 149"). Son texto de la página, no del dibujo: se leen nítidos, siguen el
// tema y los alcanza un lector de pantalla. Acá solo se los mueve, y si dos se pisan, el de atrás sube.

/** Un punto de la pantalla, en píxeles. El cartel se apoya ahí con su borde de abajo. */
export interface Anchor {
  x: number;
  y: number;
  visible: boolean;
}

interface Label {
  element: HTMLElement;
  anchor: () => Anchor;
  /** Hacia dónde va creciendo: los de arriba de un lugar, hacia arriba; los de una columna, hacia abajo. */
  below: boolean;
  /** La altura que se ve. Va detrás de la que le toca, para que no pegue saltos. */
  shownY: number | null;
}

const GAP = 5;
const CATCH_UP = 0.35;

export class Labels {
  private readonly labels = new Map<string, Label>();

  /** Pega un elemento a un punto que se mueve. Con null lo suelta. */
  pin(key: string, element: HTMLElement | null, anchor: () => Anchor, below = false): void {
    if (element) this.labels.set(key, { element, anchor, below, shownY: null });
    else this.release(key);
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
    spread(placed.filter(({ label, visible }) => visible && !label.below));
    for (const { label, x, y, visible } of placed) {
      label.shownY = label.shownY === null || still ? y : label.shownY + (y - label.shownY) * CATCH_UP;
      label.element.style.opacity = visible ? "1" : "0";
      const lift = label.below ? "0" : "-100%";
      label.element.style.transform = `translate(${x.toFixed(1)}px, ${label.shownY.toFixed(1)}px) translate(-50%, ${lift})`;
    }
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

function overlap(a: Box, b: Box): boolean {
  const sideways = Math.abs(a.x - b.x) < (a.width + b.width) / 2 + GAP;
  return sideways && a.y > b.y - b.height - GAP && a.y - a.height < b.y + GAP;
}
