// Lo que pasa un rato después: "dentro de 0,3 segundos, esto". Va con el reloj de la isla y no con el del navegador: si la
// pestaña se duerme, la isla la espera, y al cerrarla no queda nada pendiente.

interface Pending {
  at: number;
  run: () => void;
}

export class Timeline {
  now = 0;
  private pending: Pending[] = [];

  after(seconds: number, run: () => void): void {
    this.pending.push({ at: this.now + seconds, run });
  }

  advance(dt: number): void {
    this.now += dt;
    if (!this.pending.some((item) => item.at <= this.now)) return;
    const due = this.pending.filter((item) => item.at <= this.now).sort((a, b) => a.at - b.at);
    // Primero se sacan: lo que corre puede pedir algo más para después.
    this.pending = this.pending.filter((item) => item.at > this.now);
    for (const item of due) item.run();
  }

  clear(): void {
    this.pending = [];
  }
}
