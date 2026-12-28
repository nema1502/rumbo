// La credencial se inclina con el celular o con el dedo, y al inclinarse le cambia la luz.

/** Lo que se inclina, de -1 a 1 en cada eje. */
export type Lean = readonly [x: number, y: number];
const clamp = (value: number): number => Math.max(-1, Math.min(1, value));

/** Cuántos grados hay que inclinar el celular para llegar al tope. */
const FULL_LEAN = 24;
/** Qué tan rápido se acostumbra a cómo lo tiene la mano: en unos segundos, cualquier posición es la del medio. */
const SETTLE = 0.012;
/** El pulso de la mano no cuenta, así la credencial descansa cuando nadie la mueve a propósito. */
const TREMOR = 0.035;

/** Sigue la inclinación del celular. El iPhone pide permiso con un cartel, y acá no se lo pide: ahí se mueve con el dedo. */
function followPhone(onLean: (lean: Lean) => void, signal: AbortSignal): void {
  let rest: { beta: number; gamma: number } | null = null;
  let told: Lean = [0, 0];
  const listen = ({ beta, gamma }: DeviceOrientationEvent) => {
    if (beta === null || gamma === null) return;
    rest ??= { beta, gamma };
    const [front, side] = [beta - rest.beta, gamma - rest.gamma];
    // Al pasar la vertical los grados saltan de punta a punta: se empieza de nuevo desde ahí.
    if (Math.abs(front) > 90 || Math.abs(side) > 60) {
      rest = { beta, gamma };
      return;
    }
    rest.beta += front * SETTLE;
    rest.gamma += side * SETTLE;
    const lean: Lean = [clamp(side / FULL_LEAN), clamp(front / FULL_LEAN)];
    if (Math.hypot(lean[0] - told[0], lean[1] - told[1]) < TREMOR) return;
    told = lean;
    onLean(lean);
  };
  window.addEventListener("deviceorientation", listen, { signal });
}

/** El dedo o el mouse sobre la credencial. Al soltarla vuelve a su lugar. */
function followPointer(card: HTMLElement, onLean: (lean: Lean) => void, signal: AbortSignal): void {
  const leanAt = ({ clientX, clientY }: PointerEvent): Lean => {
    // El lugar de la credencial derecha, no el de la inclinada: si no, el borde le escapa al dedo.
    const { left, top, width, height } = card.parentElement!.getBoundingClientRect();
    return [clamp(((clientX - left) / width) * 2 - 1), clamp(((clientY - top) / height) * 2 - 1)];
  };
  const release = () => onLean([0, 0]);
  card.addEventListener("pointerdown", (event) => onLean(leanAt(event)), { signal });
  card.addEventListener("pointermove", (event) => onLean(leanAt(event)), { signal });
  for (const type of ["pointerleave", "pointercancel", "pointerup"] as const) card.addEventListener(type, release, { signal });
}

export function followLean(card: HTMLElement, onLean: (lean: Lean) => void, signal: AbortSignal): void {
  let isHeld = false;
  followPointer(card, (lean) => ((isHeld = lean[0] !== 0 || lean[1] !== 0), onLean(lean)), signal);
  followPhone((lean) => !isHeld && onLean(lean), signal);
}
