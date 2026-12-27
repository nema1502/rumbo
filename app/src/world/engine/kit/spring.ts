// Un valor que llega a su meta como si fuera de goma: se pasa un poco y vuelve. Así caen los lugares, crece la tierra,
// giran la aguja y las hojas de la puerta, y aparece la gente.

/** A menos de esto de la meta, y casi sin velocidad, ya llegó. */
const REST = 0.002;

export class Spring {
  value: number;
  target: number;
  velocity = 0;
  private readonly stiffness: number;
  private readonly damping: number;

  /** `stiffness` es cuánto tira hacia la meta; `damping`, cuánto lo frena. */
  constructor(value: number, stiffness: number, damping: number) {
    this.value = value;
    this.target = value;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  get resting(): boolean {
    return this.velocity === 0 && this.value === this.target;
  }

  step(dt: number): void {
    if (this.resting) return;
    this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    if (Math.abs(this.target - this.value) < REST && Math.abs(this.velocity) < REST * 10) this.jump(this.target);
  }

  /** Un empujón: se mueve y vuelve a su meta. */
  push(force: number): void {
    this.velocity += force;
  }

  /** Va a la meta sin pasar por el medio. */
  jump(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }
}
