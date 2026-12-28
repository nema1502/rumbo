// In English: the game of /auspiciar as the phone plays it. It signs, asks, retries and resumes; the screens only draw `state`.
//
// El juego de /auspiciar, del lado del celular: firma, pide, insiste y retoma. Las pantallas llaman a una función por gesto y dibujan
// `view`. La librería de Stellar se baja con el primer toque, o antes con warmUp(). Nada de acá manda una llave.
import { postJson } from "../http.ts";
import { proveReading } from "../presencia-lectura.ts";
import { bytesToBase64url, windowOf } from "../qr-codec.ts";
import { clockOffset } from "../qr-live.ts";
import { importEventKey, verifyQrPayloadInBrowser } from "../qr-verify.ts";
import { ownershipMessage } from "./ownership.ts";
import { hasSponsorKeys, sponsorKeys, type SponsorKeys } from "./phone-keys.ts";
import type { Deal, GameAction, GameAnswer, GameCaller, GameError, GameState, Signed } from "./types.ts";

/** Lo que las pantallas dibujan. */
export interface GameView {
  /** Null: este celular todavía no jugó. */
  state: GameState | null;
  /** Lo que se está haciendo de verdad mientras se pone la plata: crear su cuenta, abrir su puesto, o poner la plata en el contrato. */
  doing: "account" | "station" | "deposit" | null;
  /** True: este navegador no guarda llaves, y el juego se pierde al cerrar la pestaña. */
  unsaved: boolean;
}

/** Quien llega ahora, con lo que muestra su celular en este momento. */
export interface Visitor {
  person: number;
  name: string;
  /** Lo que dice su QR: se puede dibujar. */
  code: string;
}

/** No se pudo. Llamar otra vez a la misma función sigue desde donde quedó. */
export class GameFailed extends Error {
  /** `offline`: el pedido no llegó. `wont_sign`: lo que vino para firmar no es lo que muestra la pantalla. */
  readonly error: GameError | "offline" | "wont_sign";
  constructor(error: GameFailed["error"]) {
    super(`El juego no pudo seguir (${error})`);
    this.name = "GameFailed";
    this.error = error;
  }
}

interface GameOptions {
  /** Lo que muestra la primera pantalla (GET /api/auspiciar, o lo que trae la página). */
  deal: Deal;
  onChange?(view: GameView): void;
  /** Lo que sigue lo cambian los guiones y las pruebas, que no tienen navegador. */
  url?: string;
  fetchImpl?: typeof fetch;
  keys?: SponsorKeys;
  wait?(ms: number): Promise<void>;
}

const TIMEOUT_MS = 100_000;
/** Con otra pestaña en lo mismo, o la red ocupada, se insiste un rato antes de decir que no se pudo. */
const BUSY_TRIES = 40;
const NETWORK_TRIES = 3;
const PAUSE_MS = 1_500;
/** Con esto, lo que se firmó pudo haber entrado o no. */
const ASK_AGAIN = new Set<string>(["network", "offline", "signature"]);

export type Game = ReturnType<typeof createGame>;

export function createGame({ deal, onChange, url = "/api/auspiciar", fetchImpl, keys: given, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }: GameOptions) {
  let view: GameView = { state: null, doing: null, unsaved: false };
  let latest: GameAnswer | null = null;
  /** Cuánto se le suma al reloj de este celular para tener la hora del servidor. */
  let clock = 0;
  let mine: Promise<{ keys: SponsorKeys; caller: GameCaller }> | null = null;

  const now = () => Date.now() + clock;
  const show = (change: Partial<GameView>) => {
    view = { ...view, ...change };
    onChange?.(view);
  };
  const identity = () =>
    (mine ??= (async () => {
      const keys = given ?? (await sponsorKeys(deal.gate));
      if (!keys.saved) show({ unsaved: true });
      return { keys, caller: { account: keys.account, proof: bytesToBase64url(await keys.sign(ownershipMessage(deal.gate))), reader: bytesToBase64url(keys.reader.publicKey) } };
    })());

  /** Un pedido. Insiste si otra pestaña está en lo mismo o si la red no contestó: repetir un paso nunca lo hace dos veces. */
  async function ask(body: GameAction, tries = NETWORK_TRIES): Promise<GameAnswer> {
    const { caller } = await identity();
    for (let busy = 0, failed = 0; ; ) {
      const sent = Date.now();
      const reply = await postJson<GameAnswer>(url, { ...caller, ...body }, TIMEOUT_MS, fetchImpl).catch(() => null);
      const answer = reply?.data ?? null;
      if (answer?.now) clock = clockOffset(answer.now + (Date.now() - sent) / 2, Date.now());
      if (answer?.state) {
        latest = answer;
        show({ state: answer.state });
      }
      const error = answer ? answer.error : "offline";
      if (!error) return answer as GameAnswer;
      if (error === "busy" ? ++busy >= BUSY_TRIES : (error !== "network" && error !== "offline") || ++failed >= tries) throw new GameFailed(error);
      await wait(PAUSE_MS);
    }
  }

  /** Firma lo que falta hasta que la plata esté en el contrato. */
  async function deposit(): Promise<void> {
    show({ doing: "account" });
    try {
      const { signRequest, WontSign } = await import("./signing.ts");
      const { keys } = await identity();
      let answer = await ask({ action: "start" });
      for (let failed = 0; answer.sign.length > 0; ) {
        const steps = answer.sign.map(({ step }) => step);
        show({ doing: steps.includes("deposit") || steps.includes("phone") ? "deposit" : "station" });
        const shown = { deal, account: keys.account, station: answer.state?.station ?? null, phone: { key: bytesToBase64url(keys.reader.publicKey), counts: true } };
        let signed: Signed[];
        try {
          signed = await Promise.all(answer.sign.map((request) => signRequest(request, shown, keys.sign)));
        } catch (error) {
          throw error instanceof WontSign ? new GameFailed("wont_sign") : error;
        }
        // Lo firmado no se manda de nuevo a ciegas: se pregunta qué falta, porque puede haber entrado, o haberse vencido.
        answer = await ask({ action: "sign", signed }, 1).catch(async (error: unknown) => {
          if (!(error instanceof GameFailed) || !ASK_AGAIN.has(error.error) || ++failed >= NETWORK_TRIES) throw error;
          await wait(PAUSE_MS);
          return ask({ action: "start" });
        });
      }
    } finally {
      show({ doing: null });
    }
  }

  /** Quien llega ahora, con un código que todavía vale. Null: ya no llega nadie más. */
  async function next(): Promise<Visitor | null> {
    for (let fresh = false; ; fresh = true) {
      const who = latest?.state?.arriving.find(({ person }) => !reading.has(person));
      const code = who?.codes[windowOf(now()) - who.window];
      if (who && code) return { person: who.person, name: who.name, code };
      if (fresh || latest?.state?.phase !== "open") return null;
      await ask({ action: "look" });
    }
  }

  /** A quiénes se está leyendo ahora mismo: no vuelven a llegar mientras contesta la red. */
  const reading = new Set<number>();

  /**
   * Lee a esa persona: comprueba su código como cualquier escáner, firma "la leí" y lo manda. Termina cuando la red la contó; la
   * firma sale en el momento, así que la pantalla no tiene que esperar para leer a quien sigue.
   */
  async function read(who: Visitor): Promise<void> {
    const { keys } = await identity();
    const { eventKey, passes } = latest?.gate ?? { eventKey: "", passes: [] };
    const scope = { networkPassphrase: deal.network, gate: deal.gate };
    const checked = await verifyQrPayloadInBrowser(who.code, importEventKey(eventKey), now(), { contract: deal.gate, networkPassphrase: deal.network, passes });
    if (!checked.ok || !checked.signed) throw new GameFailed("not_read");
    const scannedAt = new Date(now()).toISOString();
    reading.add(who.person);
    try {
      await ask({ action: "read", reads: [{ code: who.code, scannedAt, proof: await proveReading(scope, checked.signed, scannedAt, keys.reader) }] });
    } finally {
      reading.delete(who.person);
    }
  }

  return {
    get view() {
      return view;
    },
    /** Baja lo que hace falta para firmar y prepara las llaves, para que el toque no espere. No le pide nada al servidor. */
    warmUp: async (): Promise<void> => void (await Promise.all([import("./signing.ts"), identity()])),
    /** Al abrir la página: si este celular ya jugó, vuelve a ese paso. No crea nada. Devuelve false si nunca jugó. */
    async resume(): Promise<boolean> {
      if (!given && !(await hasSponsorKeys(deal.gate))) return false;
      return (await ask({ action: "look" })).state !== null;
    },
    /** Crea su cuenta en la red antes de que toque el botón: ahorra unos cinco segundos. Cuenta como un juego empezado. */
    prepare: async (): Promise<void> => void (await ask({ action: "start" })),
    deposit,
    next,
    read,
    /** Lo que cambió sin que nadie toque nada, como un pago que llegó después. */
    refresh: async (): Promise<void> => void (await ask({ action: "look" })),
    /** Alguien quiere sumar a una persona que este celular no leyó. La red dice que no: queda en `state.cheat`. */
    cheat: async (): Promise<void> => void (await ask({ action: "cheat" })),
    /** Quien organiza termina el evento, y lo que sobra vuelve a esta cuenta: queda en `state.returned`. */
    finish: async (): Promise<void> => void (await ask({ action: "finish" })),
  };
}
