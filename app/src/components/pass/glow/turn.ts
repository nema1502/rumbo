// La vuelta entera que da la credencial al cambiarle el acabado, como una moneda. De canto no se ve: en ese instante se cambia, y lo
// que termina de girar ya es la otra.

const TURN_MS = 1150;
/** De canto, y otra vez de frente. En el medio se le ve el otro lado. */
const [EDGE, FRONT] = [90, 270] as const;

/** Por qué grado de la vuelta va. Terminada, o si se cortó, está de frente. */
export const angleOf = (spin: Animation | null): number => (spin?.effect?.getComputedTiming().progress ?? 1) * 360;

/** `card` queda con data-back mientras se le ve el otro lado. `onEdge`: es el momento de cambiarla. */
export function turnOver(card: HTMLElement, onEdge: () => void): Animation {
  // Se suma a la inclinación que ya tenga: si la persona la está moviendo con el dedo, no salta.
  const turns = [{ transform: "rotateY(0deg)" }, { transform: "rotateY(360deg)" }];
  const spin = card.animate(turns, { duration: TURN_MS, easing: "cubic-bezier(0.42, 0, 0.16, 1)", composite: "add" });
  let isChanged = false;
  const watch = () => {
    const angle = angleOf(spin);
    if (angle >= EDGE && !isChanged) {
      isChanged = true;
      card.dataset.back = "";
      onEdge();
    }
    if (angle >= FRONT) delete card.dataset.back;
    else requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  return spin;
}
