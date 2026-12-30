"use client";
// Las doce en la mano. Diez minutos antes se pinta el afiche de esta persona (glow/poster.ts), sin que se vea nada. Quince segundos antes la
// pantalla se pone negra y cuenta con la pared; a las doce se abre una puerta de luz atrás de ella, y queda el afiche, listo para mandar.
//
// El QR manda siempre: entra solo si la persona ya cruzó la puerta y no tiene otra ventana abierta, con un toque vuelve su credencial, y no
// salta dos veces. Quien llega tarde encuentra la puerta, que se le abre, y su afiche. Si algo de esto falla, la credencial queda como siempre.
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useSeguirDeCerca } from "@/components/evento/CredencialAlDia.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount, formatDate } from "@/i18n/index.ts";
import { browserStore } from "@/lib/browser-store.ts";
import { mantenerPantalla } from "@/lib/escaner-dispositivo.ts";
import { factsLayer, paintPoster, posterFile, type PosterLayers, type PosterWords } from "../glow/poster.ts";
import type { PassEvent } from "../PassScene.tsx";
import { twelveMemory } from "./memory.ts";
import { PosterFigure, figureIn } from "./PosterFigure.tsx";
import { Twelve } from "./Twelve.tsx";
import { useNewYear } from "./useNewYear.ts";

/** Lo que dice el afiche si se lo comparte ahora. Null si todavía no son las doce, o si no entró. */
export type PosterSource = RefObject<(() => PosterWords | null) | null>;

interface PassMidnightProps {
  passId: string;
  name: string;
  /** El personaje que armó, si armó uno. */
  character: string | null;
  event: PassEvent;
  newYear: NonNullable<PassEvent["newYear"]>;
  isSample: boolean;
  /** Ya cruzó la puerta y está quieta adentro. */
  isInside: boolean;
  /** Cuántas personas entraron. */
  entered: number;
  /** De acá lo saca la credencial encendida, para compartirlo. */
  poster: PosterSource;
  /** La tocó: vuelve su credencial, con el QR a la vista. */
  onLeave: () => void;
}

/** Con esta memoria, en gigas, no se lo intenta: ahí la credencial queda como siempre. */
const TOO_LITTLE = 1;
const isTooSmall = (): boolean => ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? Infinity) <= TOO_LITTLE;

/** Cuántas personas son se pregunta seguido hasta que falta poco, y una vez más antes de escribirlo: en el medio no se le pide nada al celular. */
const [ASKS, HUSH, ASKS_AGAIN, KNOWS] = [-60, -5, 4, 8];
/** Cada cuánto se mira si ya puede entrar. */
const LOOKS_EVERY = 500;

/** Cuando el celular no está haciendo otra cosa. */
function whenIdle(done: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(done, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(done, 300);
  return () => clearTimeout(timer);
}

function Midnight({ passId, name, character, event, newYear: night, isSample, isInside, entered, poster, onLeave }: PassMidnightProps) {
  const t = useT();
  const lang = useLang();
  const { startsAt, endsAt, place, rehearsal } = night;
  const { newYear, stage, since } = useNewYear({ startsAt, endsAt, timezone: event.timezone }, rehearsal);
  const { year, isRehearsal } = newYear ?? { year: 0, isRehearsal: false };
  const memory = useMemo(() => twelveMemory(isRehearsal ? null : browserStore(), passId, year), [isRehearsal, passId, year]);
  const figure = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<PosterLayers | null>(null);
  const [shown, setShown] = useState<{ since: number; isLate: boolean } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isOver, setOver] = useState(false);

  const { name: title, timezone } = event;
  const words = useMemo((): PosterWords => {
    const [before = "", after = ""] = t("mundo.anio.llegamos", { n: "|" }).split("|");
    return {
      name, title, year,
      joins: t("pase.anio.en"),
      together: entered > 1 ? { before, count: formatAmount(lang, entered), after } : null,
      // El evento de muestra no fue una noche de verdad, y un ensayo tampoco
      credit: isRehearsal ? t("mundo.anio.ensayo") : isSample ? "" : t("pase.anio.real"),
      where: [place, formatDate(lang, startsAt, timezone, { day: "numeric", month: "long", year: "numeric" })].filter(Boolean).join(", "),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, name, title, year, entered, isRehearsal, isSample, place, startsAt, timezone]);
  useEffect(() => {
    poster.current = () => (newYear && isInside && since() >= 0 ? words : null);
    return () => void (poster.current = null);
  }, [poster, newYear, isInside, since, words]);

  // ---------- Se pinta, y se espera ----------

  // Se mira una vez, antes de tocar nada: abrirlas también cuenta
  const canTry = useMemo(() => memory.isDue() && !isTooSmall(), [memory]);
  const isDue = canTry && isInside && !isOver && (stage !== "far" || shown !== null);
  const seen = useRef(words);
  seen.current = words;
  useEffect(() => {
    if (!isDue) return setLayers(null);
    let isGone = false;
    const paint = async () => {
      // Si la página se cae acá, la próxima vez no lo intenta. Irse o recargar no es caerse
      const leaves = () => memory.painting(false);
      window.addEventListener("pagehide", leaves);
      memory.painting(true);
      try {
        const painted = await paintPoster({ ...figureIn(figure.current!), words: seen.current });
        if (!isGone) setLayers(painted);
      } catch {
        /* este celular no puede: la credencial queda como siempre */
      }
      window.removeEventListener("pagehide", leaves);
      memory.painting(false);
    };
    const stop = whenIdle(() => void paint());
    return () => {
      isGone = true;
      stop();
    };
  }, [isDue, memory, name, title, character, year]);

  // Una vez que se leyó quedan los que eran: no cambia porque alguien llegue a la una
  const [facts, setFacts] = useState<PosterLayers["facts"] | null>(null);
  const isRead = shown !== null && stage === "late" && file !== null;
  useEffect(() => {
    if (layers && !isRead) setFacts(factsLayer(words));
  }, [layers, words, isRead]);

  // El celular de quien espera no se apaga solo
  const isAwaited = isDue && stage !== "late";
  useEffect(() => (isAwaited ? mantenerPantalla() : undefined), [isAwaited]);

  const follow = useSeguirDeCerca();
  useEffect(() => {
    if (!isAwaited || isSample) return;
    const timers = ([[ASKS, true], [HUSH, false], [ASKS_AGAIN, true], [KNOWS, false]] as const).flatMap(([at, isOn]) => {
      const left = (at - since()) * 1000;
      return left > 0 ? [setTimeout(() => follow(isOn), left)] : [];
    });
    return () => {
      timers.forEach(clearTimeout);
      follow(false);
    };
  }, [isAwaited, isSample, since, follow]);

  // ---------- Entra ----------

  const isTime = stage === "live" || stage === "late";
  useEffect(() => {
    if (!isDue || !layers || !isTime || shown) return;
    const open = () => {
      // Con el ropero abierto, o por mandar su historia, no se la interrumpe
      if (document.hidden || document.querySelector("dialog[open]")) return;
      memory.opened();
      setShown({ since: since(), isLate: stage === "late" });
    };
    open();
    const timer = setInterval(open, LOOKS_EVERY);
    return () => clearInterval(timer);
  }, [isDue, layers, isTime, shown, stage, since, memory]);

  // El archivo se arma cuando ya se sabe cuántos son: compartir contesta en el acto
  useEffect(() => {
    if (!shown || !layers || !facts || isRead) return;
    const timer = setTimeout(() => void posterFile({ ...layers, facts }).then(setFile, () => undefined), Math.max(0, shown.isLate ? 1500 : (KNOWS + 1 - since()) * 1000));
    return () => clearTimeout(timer);
  }, [shown, layers, facts, isRead, since]);
  useEffect(() => {
    if (isRead) memory.done();
  }, [isRead, memory]);

  const leave = useCallback(() => {
    memory.done();
    setOver(true);
    setShown(null);
    setFile(null);
    onLeave();
  }, [memory, onLeave]);

  return (
    <>
      {isDue && <PosterFigure place={figure} name={name} code={character} />}
      {shown && layers && facts && <Twelve layers={layers} facts={facts} {...shown} clock={since} year={year} file={file} onLeave={leave} />}
    </>
  );
}

/** Pase lo que pase acá adentro, la credencial y su QR siguen ahí. */
class Apart extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };
  static getDerivedStateFromError() {
    return { hasFailed: true };
  }
  render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}

export const PassMidnight = (props: PassMidnightProps) => (
  <Apart>
    <Midnight {...props} />
  </Apart>
);
