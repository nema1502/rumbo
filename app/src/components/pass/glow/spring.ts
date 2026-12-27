// Cómo se mueve la credencial: con peso. Un resorte que sale rápido, se pasa apenas, vuelve y se queda quieto, como la aguja de una
// brújula. Quieta no gasta nada: si nadie la mueve, no se dibuja.

export class Spring {
  value: number;
  target: number;
  velocity = 0;
  readonly #stiffness: number;
  readonly #damping: number;

  /** `bounce`: cuánto se pasa. 0 no rebota; 1 no para nunca. */
  constructor(value: number, stiffness: number, bounce: number) {
    this.value = this.target = value;
    this.#stiffness = stiffness;
    this.#damping = 2 * Math.sqrt(stiffness) * (1 - bounce);
  }

  /** Avanza `seconds`. Devuelve si todavía se está moviendo. */
  step(seconds: number): boolean {
    // De a pasitos: con un cuadro largo, un resorte duro se escapa.
    const steps = Math.max(1, Math.ceil(seconds * 240));
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += ((this.target - this.value) * this.#stiffness - this.velocity * this.#damping) * dt;
      this.value += this.velocity * dt;
    }
    if (Math.abs(this.target - this.value) > 0.0008 || Math.abs(this.velocity) > 0.006) return true;
    this.value = this.target;
    this.velocity = 0;
    return false;
  }
}

/** La curva de lo que viaja: arranca de golpe y frena largo. */
export const glide = (t: number): number => 1 - (1 - t) ** 3.2;
