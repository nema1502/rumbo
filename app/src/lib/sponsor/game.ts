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
  /** Null: este celular todavía no jugó. A quien se está leyendo ahora ya se la ve en `people`, en "waiting". */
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

/** Cada cuánto se mira lo que la red todavía está haciendo, y cuántas veces. El pago llega un cierre de la red después de contar. */
const FOLLOW_MS = 1_500;
const FOLLOW_TRIES = 60;

type Reading = Extract<GameAction, { action: "read" }>["reads"][number];

export type Game = ReturnType<typeof createGame>;

export function createGame({ onChange, url = "/api/auspiciar", ...options }: DeskOptions & { onChange?(view: GameView): void }) {
  const { deal } = options;
  let view: GameView = { state: null, doing: null, isUnsaved: false };
  let latest: GameAnswer | null = null;
  /** A quiénes se está leyendo ahora mismo, con su nombre. */
  const reading = new Map<number, string>();
  /** Lo que se firmó y no se sabe si llegó: al insistir se manda lo mismo. */
  const unsure = new Map<number, Reading>();

  const show = (change: Partial<GameView>) => {
    view = { ...view, ...change };
    onChange?.(view);
  };
  /** Lo último que contestó el servidor, con quienes se están leyendo ya adentro: la firma sale en el momento, y la red llega después. */
  const current = (): GameState | null => {
    const state = latest?.state ?? null;
    if (!state || reading.size === 0) return state;
    const known = new Set(state.people.map(({ person }) => person));
    const coming = [...reading].filter(([person]) => !known.has(person)).map(([person, name]) => ({ person, name, status: "waiting" as const, txHash: null }));
    return { ...state, people: [...state.people, ...coming], arriving: state.arriving.filter(({ person }) => !reading.has(person)) };
  };
  const desk = createDesk<GameState, GameAction>({
    ...options,
    url,
    onAnswer(answer) {
      latest = answer as GameAnswer;
      show({ state: current() });
    },
    onDoing: (doing) => show({ doing }),
  });
  const act = (action: "look" | "cheat" | "finish") => async (): Promise<void> => void (await desk.ask({ action }));

  /** El toque: 5 USDC de prueba, de su cuenta al contrato. Termina con la plata puesta: de 13 a 20 segundos, o unos diez con prepare(). */
  async function deposit(): Promise<void> {
    const { keys } = await desk.identity();
    if (!keys.saved) show({ isUnsaved: true });
    // Otro juego es otro puesto: lo que quedó del anterior no vale en este.
    unsure.clear();
    await desk.deposit({ key: bytesToBase64url(keys.reader.publicKey), counts: true });
  }

  /** Quien llega ahora, o esa persona si se dice cuál, con lo que muestra su celular en este momento. Null: ya no llega. */
  async function next(person?: number): Promise<Visitor | null> {
    for (let isFresh = false; ; isFresh = true) {
      const who = latest?.state?.arriving.find((one) => (person === undefined ? !reading.has(one.person) : one.person === person));
      const code = who?.codes[windowOf(desk.now()) - who.window];
      if (who && code) return { person: who.person, name: who.name, code };
      if (isFresh || latest?.state?.phase !== "open") return null;
      await desk.ask({ action: "look" });
    }
  }

  /** Si a la red le falta algo que ya se le pidió: contar a alguien, o pagar lo contado. */
  const isMoving = ({ phase, people, paid }: GameState): boolean => {
    const counted = people.filter(({ status }) => status === "counted").length;
    return phase === "open" && (paid < counted * Number(deal.perPerson) || people.some(({ status }) => status === "waiting"));
  };
  let isFollowing = false;
  /** Mira cómo va hasta que todos cuenten y todo lo contado esté pagado: así llega solo a la pantalla, también después de recargar. */
  async function follow(): Promise<void> {
    if (isFollowing) return;
    isFollowing = true;
    try {
      for (let i = 0; i < FOLLOW_TRIES && view.state && isMoving(view.state); i++) {
        await desk.wait(FOLLOW_MS);
        await desk.ask({ action: "look" });
      }
    } catch {
      /* sin conexión: lo muestra lo próximo que se pida */
    } finally {
      isFollowing = false;
    }
  }

  /** Comprueba el código de esa persona como cualquier escáner, y firma "la leí" con la llave de este celular. */
  async function sign(person: number): Promise<Reading> {
    const who = await next(person);
    const gate = latest?.gate;
    const scope = { networkPassphrase: deal.network, gate: deal.gate };
    const checked = who && gate && (await verifyQrPayloadInBrowser(who.code, importEventKey(gate.eventKey), desk.now(), { contract: deal.gate, networkPassphrase: deal.network, passes: gate.passes }));
    if (!checked || !checked.ok || !checked.signed) throw new SponsorFailed("not_read");
    const scannedAt = new Date(desk.now()).toISOString();
    const { keys } = await desk.identity();
    return { code: who.code, scannedAt, proof: await proveReading(scope, checked.signed, scannedAt, keys.reader) };
  }

  /**
   * Lee a esa persona. Se la ve adentro desde el toque, y termina cuando la red la contó: la pantalla puede seguir con quien viene sin
   * esperar. El pago llega solo, unos segundos después. Si falla, se puede repetir, y repetir a quien ya entró no hace nada.
   */
  async function read({ person, name }: Pick<Visitor, "person" | "name">): Promise<void> {
    const isIn = latest?.state?.people.some((one) => one.person === person);
    if (reading.has(person) || (isIn && !unsure.has(person))) return;
    reading.set(person, name);
    show({ state: current() });
    try {
      const own = unsure.get(person) ?? (await sign(person));
      unsure.set(person, own);
      await desk.ask({ action: "read", reads: [own] });
      unsure.delete(person);
    } catch (error) {
      // Lo que el servidor no reconoce se firma de nuevo la próxima vez.
      if (error instanceof SponsorFailed && error.error === "not_read") unsure.delete(person);
      throw error;
    } finally {
      reading.delete(person);
      show({ state: current() });
      void follow();
    }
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
      await desk.ask({ action: "look" });
      void follow();
      return view.state !== null;
    },
    /** Crea su cuenta en la red antes de que toque el botón: ahorra unos cinco segundos de espera. Cuenta como un juego empezado. */
    prepare: async (): Promise<void> => void (await desk.start()),
    deposit,
    /** Quien llega ahora. Null: ya no llega nadie más. */
    next: () => next(),
    read,
    /** Lo que cambió sin que nadie toque nada. */
    refresh: act("look"),
    /** Alguien quiere sumar a una persona que este celular no leyó. La red dice que no: queda en `state.cheat`. */
    cheat: act("cheat"),
    /** Quien organiza termina el evento, y lo que sobra vuelve a esta cuenta: queda en `state.returned`. */
    finish: act("finish"),
  };
}
