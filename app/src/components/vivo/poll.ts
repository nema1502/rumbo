// El ir y venir de los números de la pantalla en vivo: cuándo se piden, y qué respuesta vale cuando la red tarda más que el
// turno. No sabe de React ni de la pantalla: lo usa useLive.ts, y se prueba con una red de mentira.

/** La sesión vencida no se reintenta: hay que volver a entrar, o abrir el enlace nuevo. */
export type Connection = "ok" | "offline" | "expired";

export interface PollListener<S> {
  onState(state: S): void;
  onConnection(connection: Connection): void;
}

/** Pide los números. "expired" es que ya no puede verlos; si no hay señal, falla. */
export type Ask<S> = () => Promise<S | "expired">;

export class Poll<S extends object> {
  private readonly ask: Ask<S>;
  private readonly listener: PollListener<S>;
  /** Cuántos pedidos salieron, cuál es el más nuevo de los que ya contestaron, y cuántos faltan contestar. */
  private sent = 0;
  private answered = 0;
  private waiting = 0;

  constructor(ask: Ask<S>, listener: PollListener<S>) {
    this.ask = ask;
    this.listener = listener;
  }

  /** El turno de cada tres segundos. Con un pedido en camino no sale otro: una red lenta no se apura pidiéndole más. */
  async tick(): Promise<void> {
    if (this.waiting === 0) await this.refresh();
  }

  /** Pide ya, aunque haya un pedido en camino: ese pudo salir antes de lo que se acaba de cambiar. */
  async refresh(): Promise<void> {
    const turn = ++this.sent;
    this.waiting++;
    const answer = await this.ask().catch(() => null);
    this.waiting--;
    // Se descarta la que llega después de otra más nueva, y no la que tiene otro pedido atrás: con cada una tardando más que
    // el turno, no se mostraría ninguna.
    if (turn < this.answered) return;
    this.answered = turn;
    if (answer === null) return this.listener.onConnection("offline");
    if (answer === "expired") return this.listener.onConnection("expired");
    this.listener.onState(answer);
    this.listener.onConnection("ok");
  }
}
