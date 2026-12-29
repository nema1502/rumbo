"use client";
// El final: la credencial encendida, sin el QR, con el número de la persona en el medio, su isla y su personaje. Es lo que se
// comparte. El dibujo está completo sin la placa de video; si el celular puede, la luz se le suma encima (glow.ts), y recién acá se
// carga lo que hace falta para eso. Viene en tres acabados (finish.ts): al tocar otro da una vuelta entera y vuelve cambiada.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { BrowserTint } from "@/components/scene/BrowserTint.tsx";
import { isStill, tick } from "@/components/scene/camera.ts";
import { eventColors } from "@/components/scene/event-colors.ts";
import { useT } from "@/i18n/client.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import type { OptionalPlaceId, WorldLook } from "@/world/types.ts";
import type { Glow } from "../day.ts";
import { filmStory } from "./film.ts";
import { startFinish } from "../wardrobe/saving.ts";
import { dressOf, keepFinish, type FinishId } from "./finish.ts";
import { FinishPicker } from "./FinishPicker.tsx";
import "./glow.css";
import { mountGlow, type GlowHandle } from "./glow.ts";
import { GlowFrame, GlowGround } from "./GlowFrame.tsx";
import { GlowPerson } from "./GlowPerson.tsx";
import { eventOnCard, nameOnPlate, numberSize, plateTop, standing } from "./layout.ts";
import { paintStory, sealIn, storyFile, type StoryWords } from "./story.ts";
import { StoryDialog } from "./StoryDialog.tsx";
import { turnOver } from "./turn.ts";

/** La imagen, y después el video, se arman un rato después de que todo quedó quieto: así ya están cuando los piden. */
const PREPARE_MS = 1800;

/** En la vuelta se apaga lo que la rodea, y vuelve un rato después del cambio, ya con la tinta nueva: la ola tiene que haber pasado. */
const DARK_MS = 180;

/** Cada cuánto se fija de nuevo si ya puede. */
const RETRY_MS = 500;

/** Lo que la credencial y su sello (badge/Seal.tsx) se cuentan. */
export interface SealStage {
  /** La historia o el ropero tapan la credencial, o ella está dando la vuelta: el sello espera. */
  isCovered: boolean;
  /** Ya se sabe si hay insignia: la imagen y el video la llevan. */
  onKnown: (hasSeal: boolean) => void;
  /** Está por caer, o cayendo: lo que cuesta espera, para no trabarla. */
  onMove: (isMoving: boolean) => void;
  /** Pegó: la luz lo siente. */
  strike: () => void;
}

/** La imagen, si lleva el sello y con qué acabado salió. */
interface Story {
  sheet: HTMLCanvasElement;
  file: File;
  hasSeal: boolean;
  finish: FinishId;
}

interface GlowCardProps {
  /** El que armó, si armó uno. */
  character?: string | null;
  /** Se está vistiendo: el ropero tapa la credencial. */
  isDressing?: boolean;
  /** Tocó a la persona, para vestirla. Sin esto, no se la puede cambiar. */
  onDress?: (from: Element) => void;
  /** Eligió otro acabado. */
  onPaint?: (finish: FinishId) => void;
  look: WorldLook;
  places: readonly OptionalPlaceId[];
  /** Quiénes estaban cuando entró. */
  others: number;
  place: number | null;
  /** La hora del evento en que entró, con decimales. */
  hour: number;
  glow: Glow;
  /** Lo que lleva la imagen. */
  words: StoryWords;
  /** Lo que se lee sobre el número acá: "Con vos somos". */
  lead: string;
  /** Lo que se lee arriba: "Un QR. Todo el evento." */
  title?: string;
  /** El otro botón, al lado de compartir. */
  action?: ReactNode;
  /** Una línea debajo de los botones. */
  foot?: ReactNode;
  /** El sello de haber estado, que se pega abajo a la izquierda. */
  seal?: (stage: SealStage) => ReactNode;
}

export function GlowCard({ character, isDressing = false, onDress, onPaint, look, places, others, place, hour, glow, words, lead, title, action, foot, seal }: GlowCardProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const paint = useRef<GlowHandle | null>(null);
  const [story, setStory] = useState<Story | null>(null);
  const taken = useRef<Story | null>(null);
  const [film, setFilm] = useState<File | null>(null);
  const [isOpen, setOpen] = useState(false);
  /** Con la historia abierta la credencial queda tapada, y el video ya no espera a que esté quieta. */
  const isCovered = useRef(false);
  /** El que tocó, y el que tiene puesto: cambia recién cuando la credencial está de canto. */
  const [picked, setPicked] = useState<FinishId>(() => startFinish(character));
  const [worn, setWorn] = useState(picked);
  const [isTurning, setTurning] = useState(false);
  const turning = useRef<Promise<void> | null>(null);
  /** La luz ya está puesta, o ya se sabe que este celular no puede. */
  const [isReady, setReady] = useState(false);
  /** Null mientras no se sabe: la imagen y el video lo esperan, para no hacerse dos veces. */
  const [hasSeal, setHasSeal] = useState<boolean | null>(seal ? null : false);
  const isSealMoving = useRef(false);
  const heading = useMemo(() => eventOnCard(words.event), [words.event]);
  const dressed = useCallback((finish: FinishId) => dressOf(finish, hour, look.accent, heading.lines.length), [hour, look.accent, heading]);
  const dress = useMemo(() => dressed(worn), [dressed, worn]);
  // Lo que se pinta no cambia mientras está a la vista: se toma lo que había al abrirla. Lo único que cambia es el acabado.
  const drawn = useRef({ look, place, glow, words });
  const wears = useRef(dress);
  wears.current = dress;

  const make = useCallback(async () => {
    const [hasSeal, dress] = [sealIn(root.current!) !== null, wears.current];
    const sheet = await paintStory(root.current!, { ...drawn.current, dress, paint: paint.current });
    return { sheet, file: await storyFile(sheet), hasSeal, finish: dress.finish };
  }, []);
  const keep = useCallback((next: Story | null) => {
    taken.current = next;
    setStory(next);
  }, []);

  useEffect(() => {
    let isGone = false;
    void mountGlow(root.current!, { ...drawn.current, dress: wears.current })
      .catch(() => null)
      .then((handle) => {
        if (isGone) return handle?.close();
        paint.current = handle;
        setReady(true);
      });
    return () => {
      isGone = true;
      paint.current?.close();
      paint.current = null;
    };
  }, []);

  // Volvió del ropero: la imagen y el video eran de quien estaba antes, y quizás eligió otro acabado
  useEffect(() => {
    if (isDressing) return;
    setPicked(startFinish(character));
    keep(null);
    setFilm(null);
  }, [character, isDressing, keep]);

  useEffect(() => {
    if (picked === worn || isTurning || !isReady) return;
    const next = dressed(picked);
    const change = () => {
      flushSync(() => setWorn(picked));
      paint.current?.wear(next);
    };
    const turn = async () => {
      await paint.current?.prepare(next);
      // Con la medalla en el aire no gira: se le movería el lugar donde va a caer
      while (isSealMoving.current && root.current) await new Promise((done) => setTimeout(done, 60));
      const card = root.current?.querySelector<HTMLElement>(".glow-card");
      if (!card) return;
      if (isStill()) return change();
      const stage = root.current!;
      stage.dataset.turning = "";
      const spin = turnOver(card, () => (tick(), change(), setTimeout(() => delete stage.dataset.turning, DARK_MS)));
      paint.current?.follow(spin);
      await spin.finished;
    };
    setTurning(true);
    // La imagen y el video eran del que tenía puesto: ya no sirven
    keep(null);
    setFilm(null);
    turning.current = turn()
      .catch(() => undefined)
      .then(() => setTurning(false));
  }, [picked, worn, isTurning, isReady, dressed, keep]);

  // La imagen y el video se arman cuando todo quedó quieto y ya se sabe si llevan la medalla. Mientras se viste no: serían de la de antes
  useEffect(() => {
    if (!isReady || isTurning || isDressing || hasSeal === null) return;
    const gone = new AbortController();
    const { signal } = gone;
    const isQuiet = () => !isSealMoving.current && (paint.current?.isResting() ?? true);
    const prepare = async () => {
      if (signal.aborted) return;
      // La que se está mirando no se cambia por otra: si le falta la medalla, se hace de nuevo cuando la cierre
      const isTaken = taken.current?.hasSeal === hasSeal && taken.current.finish === worn;
      if (!isQuiet() || (isCovered.current && taken.current && !isTaken)) return void (timer = setTimeout(() => void prepare(), RETRY_MS));
      if (!isTaken) {
        const ready = await make().catch(() => null);
        if (signal.aborted) return;
        setFilm(null);
        keep(ready);
      }
      if (!paint.current || isStill()) return;
      const isFree = () => isCovered.current || isQuiet();
      const medal = taken.current?.hasSeal ? sealIn(root.current!) : null;
      const moving = await filmStory(root.current!, { ...drawn.current, dress: wears.current, paint: paint.current, medal, isFree, signal }).catch(() => null);
      if (!signal.aborted) setFilm(moving);
    };
    let timer = setTimeout(() => void prepare(), PREPARE_MS);
    return () => {
      gone.abort();
      clearTimeout(timer);
    };
  }, [isReady, isTurning, isDressing, character, hasSeal, worn, make, keep]);

  /** Son siempre las mismas: el sello no vuelve a caer porque se abra la historia. */
  const calls = useMemo(() => ({ onKnown: setHasSeal, onMove: (isMoving: boolean) => void (isSealMoving.current = isMoving), strike: () => paint.current?.strike() }), []);

  // Tapó el botón que se acababa de tocar: el foco pasa a lo que llegó, si la persona no está en otra parte de la página.
  useEffect(() => {
    const here = document.activeElement;
    if (here !== document.body && !here?.matches("#guia")) return;
    root.current?.querySelector<HTMLElement>(".glow-title, .glow-actions .boton")?.focus({ preventScroll: true });
  }, []);

  const share = async () => {
    // En plena vuelta, espera a que termine: se comparte la que eligió
    await turning.current;
    if (!taken.current) keep(await make().catch(() => null));
    isCovered.current = true;
    setOpen(true);
  };
  // La isla son cientos de piezas: no se arma de nuevo cuando la imagen y el video quedan listos. La otra, la del eclipse o la de día, se
  // dibuja recién cuando la persona toca un acabado que la lleva.
  const [wornIsle, nextIsle] = [dress.isle, dressed(picked).isle];
  const isles = useMemo(
    () => [...new Set([wornIsle, nextIsle])].sort().map((light) => (
      <div key={light} className="glow-isle" data-light={light} data-worn={light === wornIsle ? "" : undefined}>
        <FlatMap look={look} places={places} inside={others} hasGate={false} light={light} paperFlag={light === "day"} />
      </div>
    )),
    [look, places, others, wornIsle, nextIsle],
  );

  const plate = nameOnPlate(words.name);
  const stand = standing(plate.lines.length, Boolean(words.role));
  // La página tiene un solo título principal: el del final, o el nombre
  const Name = title ? "p" : "h1";
  const { sky, light, ink, edge, tag, stamp, mirror, middle } = dress;
  const style = {
    ...eventColors(look), "--sky": sky[0], "--ink": ink, "--edge": edge, "--stamp": stamp[1], "--tag": tag.paper, "--on-tag": tag.ink, "--tag-line": tag.line,
    ...Object.fromEntries(sky.map((shade, i) => [`--sky-${i}`, shade])),
    "--mirror": mirror ? `linear-gradient(${mirror.map(([at, color]) => `${color} ${at * 100}%`).join(", ")})` : "none",
    "--lead-top": middle.lead.top, "--lead": middle.lead.size, "--digits": numberSize(words.number.length, middle), "--name": plate.size, "--heading": heading.size, "--plate": plateTop(plate.lines.length, Boolean(words.role)), "--stand": stand.width, "--feet": stand.feet,
  } as CSSProperties;
  return (
    <div ref={root} className="glow" style={style} data-light={light} data-finish={worn} data-foot={foot ? "" : undefined}>
      <BrowserTint day={sky[0]} night={sky[0]} />
      <canvas className="glow-halo" aria-hidden="true" />
      {title && (
        <h1 className="glow-title" tabIndex={-1}>
          {title}
        </h1>
      )}
      <div className="glow-stage">
        <GlowFrame accent={look.accent} dress={dress} glow={glow} />
        <article className="glow-card">
          <GlowGround dress={dress} glow={glow} />
          {isles}
          <canvas className="glow-art" aria-hidden="true" />
          <p className="glow-event" data-dato>
            {heading.lines.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </p>
          <p className="glow-when" data-dato>
            <span>{words.date}</span> <b>{words.time}</b>
          </p>
          {words.number && (
            <p className="glow-count">
              <span>{lead}</span> <b className="glow-number" data-dato>{words.number}</b>
            </p>
          )}
          <div className="glow-person">
            <GlowPerson seed={words.name} code={character} finish={worn} />
          </div>
          {onDress && (
            // Antes de compartir se la puede cambiar: se toca a ella, y su etiqueta lo dice
            <button type="button" className="glow-dress" aria-haspopup="dialog" onClick={() => onDress(root.current!.querySelector(".glow-person")!)}>
              <span>{t("personaje.titulo")}</span>
              <span className="oculto-visual">{t("personaje.abrir")}</span>
            </button>
          )}
          <Name className="glow-name" data-dato>
            {plate.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
            {words.role && <small>{words.role}</small>}
          </Name>
          {seal?.({ ...calls, isCovered: isOpen || isTurning || isDressing })}
        </article>
        <FinishPicker picked={picked} accent={look.accent} hour={hour} onPick={(finish) => (keepFinish(finish), setPicked(finish), onPaint?.(finish))} />
      </div>
      <div className="scene-action glow-actions">
        {action}
        <button type="button" className={`boton ${action ? "boton-secundario" : "boton-primario"}`} onClick={() => void share()}>
          {t("pase.compartir")}
        </button>
        {foot}
      </div>
      {isOpen && story && <StoryDialog {...story} film={film} onBroken={() => setFilm(null)} onClose={() => ((isCovered.current = false), setOpen(false))} />}
    </div>
  );
}
