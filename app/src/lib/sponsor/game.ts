// In English: the game of /auspiciar as the phone plays it. One function per gesture; the screens only draw `view`.
//
// El juego de /auspiciar, del lado del celular: una función por gesto, y las pantallas dibujan `view`. Recargar en cualquier momento y
// llamar a resume() vuelve al mismo paso.
import { proveReading } from "../presencia-lectura.ts";
import { bytesToBase64url, windowOf } from "../qr-codec.ts";
import { importEventKey, verifyQrPayloadInBrowser } from "../qr-verify.ts";
import { SponsorFailed, createDesk, type DeskOptions, type Doing } from "./desk.ts";
import { hasSponsorKeys } from "./phone-keys.ts";
import type { GameAction, GameAnswer, GameState } from "./types.ts";

export { SponsorFailed } from "./desk.ts";

/** Lo que las pantallas dibujan. */
export interface GameView {
  /** Null: este celular todavía no jugó. */
  state: GameState | null;
  doing: Doing;
  /** True: este navegador no guarda llaves, y el juego se pierde al cerrar la pestaña. */
  isUnsaved: boolean;
}

/** Quien llega ahora, con lo que muestra su celular en este momento. */
export interface Visitor {
  person: number;
  name: string;
  /** Lo que dice su QR: se puede dibujar. */
  code: string;
}

/** Cada cuánto se mira si ya se pagó lo contado, y cuántas veces: el pago llega un cierre de la red después. */
const FOLLOW_MS = 1_500;
const FOLLOW_TRIES = 25;

export type Game = ReturnType<typeof createGame>;

export function createGame({ onChange, url = "/api/auspiciar", ...options }: DeskOptions & { onChange?(view: GameView): void }) {
  const { deal } = options;
  let view: GameView = { state: null, doing: null, isUnsaved: false };
  let latest: GameAnswer | null = null;
  /** A quiénes se está leyendo ahora mismo: no vuelven a llegar mientras contesta la red. */
  const reading = new Set<number>();

  const show = (change: Partial<GameView>) => {
    view = { ...view, ...change };
    onChange?.(view);
  };
  const desk = createDesk<GameState, GameAction>({
    ...options,
    url,
    onAnswer(answer) {
      latest = answer as GameAnswer;
      show({ state: answer.state });
    },
    onDoing: (doing) => show({ doing }),
  });
  const act = (action: "look" | "cheat" | "finish") => async (): Promise<void> => void (await desk.ask({ action }));

  /** El toque: 5 USDC de prueba, de su cuenta al contrato. Termina con la plata puesta, unos catorce segundos después; nueve con prepare(). */
  async function deposit(): Promise<void> {
    const { keys } = await desk.identity();
    if (!keys.saved) show({ isUnsaved: true });
    await desk.deposit({ key: bytesToBase64url(keys.reader.publicKey), counts: true });
  }

  /** Quien llega ahora, con un código que todavía vale. Null: ya no llega nadie más. */
  async function next(): Promise<Visitor | null> {
    for (let isFresh = false; ; isFresh = true) {
      const who = latest?.state?.arriving.find(({ person }) => !reading.has(person));
      const code = who?.codes[windowOf(desk.now()) - who.window];
      if (who && code) return { person: who.person, name: who.name, code };
      if (isFresh || latest?.state?.phase !== "open") return null;
      await desk.ask({ action: "look" });
    }
  }

  const isOwed = ({ phase, people, paid }: GameState): boolean => phase === "open" && paid < people.filter(({ status }) => status === "counted").length * Number(deal.perPerson);
  let isFollowing = false;
  /** Mira cómo va hasta que todo lo contado esté pagado: así `state.paid` llega solo a la pantalla. */
  async function follow(): Promise<void> {
    if (isFollowing) return;
    isFollowing = true;
    try {
      for (let i = 0; i < FOLLOW_TRIES && view.state && isOwed(view.state); i++) {
        await desk.wait(FOLLOW_MS);
        await desk.ask({ action: "look" });
      }
    } catch {
      /* sin conexión: lo muestra lo próximo que se pida */
    } finally {
      isFollowing = false;
    }
  }

  /**
   * Lee a esa persona: comprueba su código como cualquier escáner, firma "la leí" y lo manda. Termina cuando la red la contó; la
   * firma sale en el momento, así que la pantalla puede seguir con quien viene sin esperar. El pago llega solo, unos segundos después.
   */
  async function read(who: Visitor): Promise<void> {
    reading.add(who.person);
    try {
      const { keys } = await desk.identity();
      const { eventKey, passes } = latest?.gate ?? { eventKey: "", passes: [] };
      const checked = eventKey && (await verifyQrPayloadInBrowser(who.code, importEventKey(eventKey), desk.now(), { contract: deal.gate, networkPassphrase: deal.network, passes }));
      if (!checked || !checked.ok || !checked.signed) throw new SponsorFailed("not_read");
      const scannedAt = new Date(desk.now()).toISOString();
      const proof = await proveReading({ networkPassphrase: deal.network, gate: deal.gate }, checked.signed, scannedAt, keys.reader);
      await desk.ask({ action: "read", reads: [{ code: who.code, scannedAt, proof }] });
    } finally {
      reading.delete(who.person);
    }
    void follow();
  }

  return {
    get view() {
      return view;
    },
    /** Baja la librería y prepara las llaves para que el toque no espere. No le pide nada al servidor. */
    warmUp: desk.warmUp,
    /** Al abrir la página: si este celular ya jugó, vuelve a ese paso. No crea nada. Devuelve false si nunca jugó. */
    async resume(): Promise<boolean> {
      if (!options.keys && !(await hasSponsorKeys(deal.gate))) return false;
      return (await desk.ask({ action: "look" })).state !== null;
    },
    /** Crea su cuenta en la red antes de que toque el botón: ahorra unos cinco segundos de espera. Cuenta como un juego empezado. */
    prepare: async (): Promise<void> => void (await desk.start()),
    deposit,
    next,
    read,
    /** Lo que cambió sin que nadie toque nada. */
    refresh: act("look"),
    /** Alguien quiere sumar a una persona que este celular no leyó. La red dice que no: queda en `state.cheat`. */
    cheat: act("cheat"),
    /** Quien organiza termina el evento, y lo que sobra vuelve a esta cuenta: queda en `state.returned`. */
    finish: act("finish"),
  };
}
