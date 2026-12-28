// In English: what the game and a real sponsor's page share on the phone: who they are, how they ask, how they sign and how they insist.
//
// Lo que comparten el juego y la página de quien auspicia, del lado del celular: con qué llave pide, cómo insiste y cómo firma lo que
// falta. La librería de Stellar se baja con la primera firma, o antes con warmUp(). Nada de acá manda una llave.
import { postJson } from "../http.ts";
import { bytesToBase64url } from "../qr-codec.ts";
import { clockOffset } from "../qr-live.ts";
import { ownershipMessage } from "./ownership.ts";
import { sponsorKeys, type SponsorKeys } from "./phone-keys.ts";
import type { Deal, SignRequest, Signed, SponsorAnswer, SponsorCaller, SponsorError } from "./types.ts";

/** No se pudo. Llamar otra vez a la misma función sigue desde donde quedó. */
export class SponsorFailed extends Error {
  /** `offline`: el pedido no llegó. `wont_sign`: lo que vino para firmar no es lo que muestra la pantalla, y no se firmó. */
  readonly error: SponsorError | "offline" | "wont_sign";
  constructor(error: SponsorFailed["error"]) {
    super(`No se pudo seguir con el auspicio (${error})`);
    this.name = "SponsorFailed";
    this.error = error;
  }
}

/** Lo que se está haciendo de verdad mientras se pone la plata: crear su cuenta, abrir su puesto, o ponerla en el contrato. */
export type Doing = "account" | "station" | "deposit" | null;

export interface DeskOptions {
  /** Lo que muestra la pantalla antes de empezar. */
  deal: Deal;
  /** Lo que sigue lo cambian los guiones y las pruebas, que no tienen navegador. */
  url?: string;
  fetchImpl?: typeof fetch;
  keys?: SponsorKeys;
  wait?(ms: number): Promise<void>;
}

interface Desk<State, Action> extends DeskOptions {
  url: string;
  /** El pedido con que se empieza a poner la plata. */
  begin: Action;
  /** Con cada respuesta que trae cómo quedó, también si algo falló. */
  onAnswer(answer: SponsorAnswer<State>): void;
  onDoing(doing: Doing): void;
}

/** Lo que se tocó: qué pasos se firman con ese toque y, si es sobre un celular, cuál y para qué. */
export interface Touch {
  steps: ReadonlyArray<SignRequest["step"]>;
  phone?: { key: string; counts: boolean };
}
const PUT_MONEY: Touch["steps"] = ["money", "station", "deposit"];

const TIMEOUT_MS = 100_000;
/** Con otra pestaña en lo mismo se espera un rato, y si la red no contesta se insiste, antes de decir que no se pudo. */
const BUSY_TRIES = 40;
const NETWORK_TRIES = 3;
const PAUSE_MS = 1_500;
/** Con esto, lo que se firmó pudo haber entrado o no. */
const ASK_AGAIN = new Set<string>(["network", "offline", "signature"]);
/** Lo que el servidor ya había dicho que falta firmar sirve durante este rato, sin preguntarlo otra vez. */
const STILL_GOOD_MS = 30_000;

/** La librería de Stellar. Sin conexión no baja, y la próxima vez se intenta de nuevo. */
const loadSigning = () =>
  import("./signing.ts").catch((): never => {
    throw new SponsorFailed("offline");
  });

/** Adelantar trabajo nunca falla: si algo no se puede, lo dice el toque. */
const quietly = (work: Promise<unknown>): Promise<void> => work.then(() => undefined, () => undefined);

export function createDesk<State extends { station: number | null }, Action extends { action: string }>({ deal, url, begin, fetchImpl, keys: given, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), onAnswer, onDoing }: Desk<State, Action>) {
  /** Cuánto se le suma al reloj de este celular para tener la hora del servidor. */
  let clock = 0;
  let mine: Promise<{ keys: SponsorKeys; caller: SponsorCaller }> | null = null;
  /** De cuándo es lo último que se mostró: con dos pedidos a la vez, el más viejo puede llegar después. */
  let shownAt = 0;
  /** Lo último que se empezó, y cuándo. */
  let begun: { answer: SponsorAnswer<State>; at: number } | null = null;
  let starting: Promise<SponsorAnswer<State>> | null = null;
  const identity = () =>
    (mine ??= (async () => {
      const keys = given ?? (await sponsorKeys(deal.gate));
      return { keys, caller: { account: keys.account, proof: bytesToBase64url(await keys.sign(ownershipMessage(deal.gate))), reader: bytesToBase64url(keys.reader.publicKey) } };
    })());

  /** Un pedido. Repetir un paso nunca lo hace dos veces, así que se puede insistir. */
  async function ask(body: Action, tries = NETWORK_TRIES): Promise<SponsorAnswer<State>> {
    const { caller } = await identity();
    for (let busy = 0, failed = 0; ; ) {
      const sent = Date.now();
      const reply = await postJson<SponsorAnswer<State>>(url, { ...caller, ...body }, TIMEOUT_MS, fetchImpl).catch(() => null);
      const answer = reply?.data ?? null;
      if (answer?.now) clock = clockOffset(answer.now + (Date.now() - sent) / 2, Date.now());
      if (answer?.state && answer.now >= shownAt) {
        shownAt = answer.now;
        onAnswer(answer);
      }
      const error = answer ? answer.error : "offline";
      if (!error) return answer as SponsorAnswer<State>;
      const isOver = error === "busy" ? ++busy >= BUSY_TRIES : (error !== "network" && error !== "offline") || ++failed >= tries;
      if (isOver) throw new SponsorFailed(error);
      await wait(PAUSE_MS);
    }
  }

  /** Firma lo que pide esa respuesta, y lo que pidan las que siguen, hasta que no falte nada. Con un paso que no es de ese toque no firma ninguno. */
  async function signAll(first: SponsorAnswer<State>, again: () => Promise<SponsorAnswer<State>>, { steps, phone }: Touch): Promise<void> {
    const { signRequest, WontSign } = await loadSigning();
    const { keys } = await identity();
    const sign = async (requests: SignRequest[], station: number | null): Promise<Signed[]> => {
      if (!requests.every(({ step }) => steps.includes(step))) throw new SponsorFailed("wont_sign");
      try {
        return await Promise.all(requests.map((request) => signRequest(request, { deal, account: keys.account, station, phone }, keys.sign)));
      } catch (error) {
        throw error instanceof WontSign ? new SponsorFailed("wont_sign") : error;
      }
    };
    let answer = first;
    for (let failed = 0; answer.sign.length > 0; ) {
      onDoing(answer.sign.some(({ step }) => step === "money" || step === "station") ? "station" : "deposit");
      const signed = await sign(answer.sign, answer.state?.station ?? null);
      // Lo firmado no se manda de nuevo a ciegas: se pregunta qué falta, porque puede haber entrado, o haberse vencido.
      answer = await ask({ action: "sign", signed } as unknown as Action, 1).catch(async (error: unknown) => {
        if (!(error instanceof SponsorFailed) || !ASK_AGAIN.has(error.error) || ++failed >= NETWORK_TRIES) throw error;
        await wait(PAUSE_MS);
        return again();
      });
    }
  }

  /** Empieza, o sigue lo que estaba a medias. Quien toca el botón mientras se prepara su cuenta espera eso, y no pide dos veces. */
  const start = () =>
    (starting ??= (async () => {
      const answer = await ask(begin);
      begun = { answer, at: Date.now() };
      return answer;
    })().finally(() => (starting = null)));

  return {
    ask,
    signAll,
    identity,
    wait,
    /** La hora del servidor, según este celular. */
    now: () => Date.now() + clock,
    /** Baja lo que hace falta para firmar y prepara las llaves. No le pide nada al servidor. */
    warmUp: () => quietly(Promise.all([loadSigning(), identity()])),
    /** Crea su cuenta en la red antes de que toque el botón. */
    prepare: () => quietly(start()),
    /** Pone la plata: firma cada paso que falta. Los dos usos empiezan igual. */
    async deposit(phone?: Touch["phone"]): Promise<void> {
      onDoing("account");
      try {
        const ready = begun && begun.answer.sign.length > 0 && Date.now() - begun.at < STILL_GOOD_MS ? begun.answer : null;
        begun = null;
        await signAll(ready ?? (await start()), start, phone ? { steps: [...PUT_MONEY, "phone"], phone } : { steps: PUT_MONEY });
      } finally {
        begun = null;
        onDoing(null);
      }
    },
  };
}
