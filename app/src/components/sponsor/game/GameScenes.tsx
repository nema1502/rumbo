"use client";
// Las escenas del juego de /auspiciar. El frasco y las cinco monedas son siempre los mismos, y cambian de lugar: de su mano al frasco, del
// frasco a quien organiza, y lo que sobra de vuelta. Acá se arma; en qué escena va lo dice steps.ts, y cómo se mueve, game.css.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { isStill, tick, wave } from "@/components/scene/camera.ts";
import { Person } from "@/components/scene/Person.tsx";
import { Scene, type SceneTone } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { useActionFocus } from "@/components/pass/useActionFocus.ts";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { firstName } from "@/lib/em-width.ts";
import type { GameView, Visitor } from "@/lib/sponsor/game.ts";
import type { Deal, GameState } from "@/lib/sponsor/types.ts";
import type { WorldLook } from "@/world/types.ts";
import { Ground } from "../Ground.tsx";
import { useSettled } from "../useSettled.ts";
import { Coin, type Flights } from "./Coins.tsx";
import { Arriving, Entering, type Guest } from "./Door.tsx";
import { Hand } from "./Hand.tsx";
import { Jar } from "./Jar.tsx";
import { PEOPLE_TO_READ, PUTTING, STAYS_MS, coinsOf, comeIn, puttingDone, stepOf, type CoinPlace, type Gesture, type Step } from "./steps.ts";
import "./game.css";

/** Quien organiza, y quien no vino: el primero es siempre la misma persona; la otra está sin pintar. */
const ORGANIZER = "Orga";
/** La luz de cada escena. Dos seguidas con la misma no cambian de cielo. */
const TONES: Record<Step, SceneTone> = { put: "night", putting: "night", arrive: "dawn", trap: "dusk", trying: "dusk", refused: "dusk", back: "night", end: "dawn" };
/** Lo que tarda en irse quien se acaba de leer: hasta ahí, un segundo toque no lee a quien sigue. */
const NEXT_IN_MS = 620;
/** Cada cuánto empujan el frasco: lo mismo que dura fake-tries, en game.css. */
const HITS_EVERY_MS = 980;
/** Lo que se ve antes de que aparezca el botón que sigue: quien venía tocando rápido para leer a la gente no se saltea la trampa ni el no. */
const RESTS_MS: Partial<Record<Step, number>> = { trap: 600, refused: 1500 };

interface GameScenesProps {
  deal: Deal;
  look: WorldLook;
  view: GameView;
  gesture: Gesture;
  visitor: Visitor | null;
  /** Al abrir la página, la plata estaba a medio poner. */
  isHalf: boolean;
  onPrepare(): void;
  onDeposit(): void;
  onRead(who: Visitor): void;
  onCheat(): void;
  onFinish(): void;
  /** Terminó y ya se vio volver la plata. */
  onEnd(): void;
}

export function GameScenes({ deal, look, view: { state, doing, isUnsaved }, gesture, visitor, isHalf, onPrepare, onDeposit, onRead, onCheat, onFinish, onEnd }: GameScenesProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const jar = useRef<HTMLDivElement>(null);
  const step = useStep(stepOf(state, gesture), jar);
  const isSlow = useSlow(gesture);
  // Antes de pintar: así el final entra con la misma ola que las demás escenas.
  useLayoutEffect(() => {
    if (step === "end") onEnd();
  }, [step, onEnd]);

  const flights: Flights = useRef(new Map<number, DOMRect>());
  const coins = coinsOf(state, deal.maxPeople, Number(deal.perPerson));
  const at = (place: CoinPlace) => coins.filter((coin) => coin.place === place);
  const [inHand, inJar, spent] = [at("hand"), at("jar"), at("organizer")];
  // Con las tres leídas no llega nadie más, y no hay qué tocar: sigue la trampa.
  const isEveryoneIn = comeIn(state?.people ?? []).length >= PEOPLE_TO_READ;
  const guest = isEveryoneIn ? null : visitor;
  const { last, isReading, read } = useReading(guest, onRead);
  const isSettled = useSettled(step, RESTS_MS[step] ?? 0);
  // Un golpecito cuando la red confirma cada pago.
  const settled = spent.filter(({ isFirm }) => isFirm).length;
  useEffect(() => {
    if (settled > 0) tick(6);
  }, [settled]);
  // Cada golpe contra el frasco se siente en la mano, y el no, mucho más.
  useEffect(() => {
    if (step === "refused") tick([40, 50, 40, 50, 160]);
    if (step !== "trying" || isStill()) return;
    const hits = setInterval(() => tick(7), HITS_EVERY_MS);
    return () => clearInterval(hits);
  }, [step]);

  const go = (then: () => void) => () => {
    if (!isSettled) return;
    tick(14);
    then();
  };
  const rests = { "aria-disabled": !isSettled, "data-rests": !isSettled || undefined };
  const button: Partial<Record<Step, ReactNode>> = {
    // Un formulario, y no onClick: lo que se toca antes de que la página despierte no se pierde.
    put: (
      <form action={go(onDeposit)}>
        <Boton type="submit" grande>
          {isHalf ? t("auspiciar.falla.seguir") : t("auspiciar.poner.boton", { n: deal.maxPeople * Number(deal.perPerson) })}
        </Boton>
      </form>
    ),
    arrive: (
      <Boton grande aria-disabled={!guest || isReading} data-rests={isEveryoneIn || undefined} onClick={read}>
        {t("auspiciar.leer.boton")}
      </Boton>
    ),
    trap: (
      <Boton grande {...rests} onClick={go(onCheat)}>
        {t("auspiciar.trampa.boton")}
      </Boton>
    ),
    refused: (
      <Boton grande {...rests} onClick={go(onFinish)}>
        {t("auspiciar.trampa.seguir")}
      </Boton>
    ),
  };
  useActionFocus(root, button[step] ? step : null);

  return (
    <div ref={root} tabIndex={-1} className="game">
      <Scene tone={TONES[step]} look={look} className={`game-scene step-${step}`} action={button[step] ?? <GameWaits step={step} doing={doing} state={state} />}>
        <SceneBar aside={t("auspiciar.prueba")} />
        {/* Lo que cambia arriba lo oye también quien no lo ve */}
        <div className="game-says" aria-live="polite">
          <Words step={step} state={state} last={last} note={isUnsaved && step === "putting" ? "auspiciar.poner.sinGuardar" : isSlow ? "auspiciar.guardando.lento" : null} />
        </div>
        <div className="game-stage" onPointerDown={step === "put" ? onPrepare : undefined}>
          <Ground />
          {(step === "put" || step === "putting" || step === "back") && (
            <Hand>
              {inHand.map((coin, order) => (
                <Coin key={coin.id} coin={coin} order={order} flights={flights} />
              ))}
            </Hand>
          )}
          {step !== "end" && (
            <Jar jar={jar} label={t("auspiciar.frasco", { n: inJar.length })} turns={spent.length}>
              {inJar.map((coin, order) => (
                <Coin key={coin.id} coin={coin} order={order} flights={flights} />
              ))}
            </Jar>
          )}
          {(step === "arrive" || step === "trap" || step === "trying" || step === "refused") && (
            <div className="game-organizer">
              <div className="game-organizer-moves" key={spent.length} data-glad={spent.length > 0 || undefined}>
                <Person seed={ORGANIZER} />
              </div>
              <span className="game-tag">{t("auspiciar.organiza")}</span>
              <div className="game-pile">
                {spent.map((coin) => (
                  <Coin key={coin.id} coin={coin} flights={flights} />
                ))}
              </div>
            </div>
          )}
          {step === "arrive" && (
            <>
              <i className="game-bridge" />
              {last && <Entering key={last.person} guest={last} />}
              {guest && <Arriving key={`${guest.person} comes`} guest={guest} code={guest.code} isNext={last !== null} />}
            </>
          )}
          {(step === "trap" || step === "trying" || step === "refused") && (
            <div className="game-fake">
              <div className="game-fake-moves">
                <Person seed={ORGANIZER} bare />
              </div>
            </div>
          )}
        </div>
        {step === "arrive" && last && <i key={last.person} className="game-green" />}
        {step === "refused" && <i className="game-red" />}
      </Scene>
    </div>
  );
}

// ---------- En qué escena va ----------

/** La escena que se ve. La que terminó se queda un momento, hasta que las monedas llegan, y la que sigue entra con su luz desde el frasco. */
function useStep(target: Step, jar: RefObject<HTMLElement | null>): Step {
  const [step, setStep] = useState(target);
  useEffect(() => {
    if (target === step) return;
    // Al volver a abrir la página se entra derecho donde se había quedado.
    const stays = step === "put" ? 0 : STAYS_MS[step];
    const timer = setTimeout(() => {
      const change = () => flushSync(() => setStep(target));
      if (TONES[target] === TONES[step] || !jar.current) change();
      else void wave(() => setStep(target), jar.current);
    }, stays);
    return () => clearTimeout(timer);
  }, [target, step, jar]);
  return step;
}

/** Casi siempre la red contesta antes que esto. Si no, se dice que es ella. */
const SLOW_MS = 18_000;
function useSlow(gesture: Gesture): boolean {
  const [slow, setSlow] = useState<Gesture>(null);
  useEffect(() => {
    if (!gesture) return;
    const timer = setTimeout(() => setSlow(gesture), SLOW_MS);
    return () => clearTimeout(timer);
  }, [gesture]);
  return gesture !== null && slow === gesture;
}

/** Leer es del dedo: la persona entra con el toque, y la red la cuenta después. */
function useReading(visitor: Visitor | null, onRead: (who: Visitor) => void) {
  const [last, setLast] = useState<Guest | null>(null);
  const [isReading, setReading] = useState(false);
  useEffect(() => {
    if (!isReading) return;
    const timer = setTimeout(() => setReading(false), NEXT_IN_MS);
    return () => clearTimeout(timer);
  }, [isReading]);
  const read = () => {
    if (!visitor || isReading) return;
    tick([18, 40, 30]);
    setReading(true);
    setLast({ person: visitor.person, name: visitor.name });
    onRead(visitor);
  };
  return { last, isReading, read };
}

// ---------- Lo que se lee ----------

type Say = ReturnType<typeof useT>;

/** `note`: una línea más mientras se espera, si la escena no tiene la suya. */
function Words({ step, state, last, note }: { step: Step; state: GameState | null; last: Guest | null; note: string | null }) {
  const t = useT();
  if (step === "refused") {
    const { txHash, code = 0 } = state?.cheat ?? {};
    return (
      <header className="game-words">
        <h1 className="game-no">{t("auspiciar.trampa.no")}</h1>
        <p className="game-line">{t("auspiciar.trampa.porque")}</p>
        {txHash && (
          <a className="game-proof" href={`https://stellar.expert/explorer/testnet/tx/${txHash}`} target="_blank" rel="noopener noreferrer">
            {t("auspiciar.trampa.ver", { n: code })}
          </a>
        )}
      </header>
    );
  }
  const [title, line = note && t(note)] = wordsOf(t, step, state, last);
  return (
    <header className="game-words llegan" key={step === "arrive" ? `arrive ${last?.person}` : step}>
      <h1>{title}</h1>
      {line && <p className="game-line">{line}</p>}
    </header>
  );
}

function wordsOf(t: Say, step: Step, state: GameState | null, last: Guest | null): [title: ReactNode, line?: ReactNode] {
  switch (step) {
    case "putting":
      return [t("auspiciar.guardando.titulo")];
    case "arrive":
      return arriveWords(t, state, last);
    case "trap":
    case "trying":
      return [t("auspiciar.trampa.titulo"), t("auspiciar.trampa.texto")];
    case "back":
    case "end":
      return [state?.returned == null ? t("auspiciar.vuelve.titulo") : t("auspiciar.vuelve.listo", { n: state.returned })];
    default:
      return [t("auspiciar.poner.titulo"), t("auspiciar.poner.texto")];
  }
}

/** Quién llegó y, desde la segunda, por quién se acaba de pagar. Después de la última, solo eso. */
function arriveWords(t: Say, state: GameState | null, last: Guest | null): [title: ReactNode, line?: ReactNode] {
  const paid = last && <Named key="paid" text={t("auspiciar.leer.hecho", { nombre: "|" })} name={firstName(last.name)} />;
  const next = state && comeIn(state.people).length < PEOPLE_TO_READ ? state.arriving[0] : undefined;
  if (!next) return [paid];
  return [<Named key="who" text={t("auspiciar.leer.titulo", { nombre: "|" })} name={firstName(next.name)} />, paid ?? t("auspiciar.leer.texto")];
}

/** Una frase con un nombre adentro. El nombre es un dato, y no se cuenta entre las palabras de la pantalla. */
function Named({ text, name }: { text: string; name: string }) {
  const [before = "", after = ""] = text.split("|");
  return (
    <>
      {before}
      <span data-dato>{name}</span>
      {after}
    </>
  );
}

/** En lugar del botón, mientras contesta la red: qué está pasando de verdad. */
function GameWaits({ step, doing, state }: { step: Step; doing: GameView["doing"]; state: GameState | null }) {
  const t = useT();
  if (step === "putting") {
    const done = puttingDone(doing, state !== null && state.phase !== "signing");
    return (
      <div className="game-waits" role="status">
        <ol className="game-steps">
          {PUTTING.map((what, i) => (
            <li key={what} data-is={i < done ? "done" : i === done ? "now" : undefined} aria-current={i === done ? "step" : undefined}>
              <Medal what={what} />
              {t(`auspiciar.guardando.${what}`)}
            </li>
          ))}
        </ol>
      </div>
    );
  }
  const says = step === "trying" ? "auspiciar.trampa.probando" : step === "back" && state?.returned == null ? "auspiciar.vuelve.espera" : null;
  return (
    <div className="game-waits" role="status">
      {says && <p className="game-waiting">{t(says)}</p>}
    </div>
  );
}

/** Los tres pasos de poner la plata: su llave, el lector de su celular y su plata. */
const MEDALS: Record<(typeof PUTTING)[number], ReactNode> = {
  key: <path d="M20 28a8 8 0 1 1 7.4-11H42v7h-4v5h-6v-5h-4.6A8 8 0 0 1 20 28Zm0-10.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" transform="translate(-3 5)" />,
  scanner: <path d="M13 13h10v4.4h-5.6V23H13ZM39 13v10h-4.4v-5.6H29V13ZM39 39H29v-4.4h5.6V29H39ZM13 39V29h4.4v5.6H23V39ZM21.5 21.5h9v9h-9Z" />,
  money: <path d="M26 12a14 14 0 1 0 0 28 14 14 0 0 0 0-28Zm2.8 21h-4.6V22.6l-3.2 1.5v-4.2l4.3-2.4h3.5Z" />,
};
const Medal = ({ what }: { what: (typeof PUTTING)[number] }) => (
  <svg viewBox="0 0 52 52" aria-hidden="true">
    <circle className="medal-ring" cx="26" cy="26" r="23.5" />
    {MEDALS[what]}
  </svg>
);
