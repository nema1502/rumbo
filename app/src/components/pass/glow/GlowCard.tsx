"use client";
// El final: la credencial encendida, sin el QR, con el número de la persona en el medio, su isla y su personaje. Es lo que se
// comparte. El dibujo está completo sin la placa de video; si el celular puede, la luz se le suma encima (glow.ts), y recién acá se
// carga lo que hace falta para eso.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Person } from "@/components/aura/Person.tsx";
import { isStill } from "@/components/aura/camera.ts";
import { eventColors } from "@/components/aura/event-colors.ts";
import { useT } from "@/i18n/client.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import type { OptionalPlaceId, WorldLook } from "@/world/types.ts";
import type { Glow } from "../day.ts";
import { filmStory } from "./film.ts";
import "./glow.css";
import { mountGlow, type GlowHandle } from "./glow.ts";
import { GlowFrame } from "./GlowFrame.tsx";
import { eventOnCard, nameOnPlate, numberSize, plateTop } from "./layout.ts";
import { lettersOn, lightOf, skyAt } from "./sky.ts";
import { paintStory, sealIn, storyFile, type StoryWords } from "./story.ts";
import { StoryDialog } from "./StoryDialog.tsx";

/** La imagen, y después el video, se arman un rato después de que todo quedó quieto: así ya están cuando los piden. */
const PREPARE_MS = 1800;

/** Cada cuánto se fija de nuevo si ya puede. */
const RETRY_MS = 500;

/** Lo que la credencial y su sello (badge/Seal.tsx) se cuentan. */
export interface SealStage {
  /** La historia está abierta, y tapa la credencial: el sello espera. */
  isCovered: boolean;
  /** Ya se sabe si hay insignia: la imagen y el video la llevan. */
  onKnown: (hasSeal: boolean) => void;
  /** Está por caer, o cayendo: lo que cuesta espera, para no trabarla. */
  onMove: (isMoving: boolean) => void;
  /** Pegó: la luz lo siente. */
  strike: () => void;
}

/** La imagen, y si lleva el sello. */
interface Story {
  sheet: HTMLCanvasElement;
  file: File;
  hasSeal: boolean;
}

interface GlowCardProps {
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

export function GlowCard({ look, places, others, place, hour, glow, words, lead, title, action, foot, seal }: GlowCardProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const paint = useRef<GlowHandle | null>(null);
  const [story, setStory] = useState<Story | null>(null);
  const taken = useRef<Story | null>(null);
  const [film, setFilm] = useState<File | null>(null);
  const [isOpen, setOpen] = useState(false);
  /** Con la historia abierta la credencial queda tapada, y el video ya no espera a que esté quieta. */
  const isCovered = useRef(false);
  /** Ya se probó prender la luz, haya podido o no. */
  const [isLit, setLit] = useState(false);
  /** Null mientras no se sabe: la imagen y el video lo esperan, para no hacerse dos veces. */
  const [hasSeal, setHasSeal] = useState<boolean | null>(seal ? null : false);
  const isSealMoving = useRef(false);
  const [sky, light] = [skyAt(hour), lightOf(hour)];
  // Lo que se pinta no cambia mientras está a la vista: se toma lo que había al abrirla.
  const drawn = useRef({ look, sky, light, place, glow, words });

  const make = useCallback(async () => {
    const hasSeal = sealIn(root.current!) !== null;
    const sheet = await paintStory(root.current!, { ...drawn.current, paint: paint.current });
    return { sheet, file: await storyFile(sheet), hasSeal };
  }, []);
  const keep = useCallback((next: Story | null) => {
    taken.current = next;
    setStory(next);
  }, []);

  useEffect(() => {
    let isGone = false;
    void mountGlow(root.current!, drawn.current)
      .catch(() => null)
      .then((handle) => {
        if (isGone) return handle?.close();
        paint.current = handle;
        setLit(true);
      });
    return () => {
      isGone = true;
      paint.current?.close();
      paint.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isLit || hasSeal === null) return;
    let isGone = false;
    const gone = new AbortController();
    const isQuiet = () => !isSealMoving.current && (paint.current?.isResting() ?? true);
    const prepare = async () => {
      if (isGone) return;
      // La que se está mirando no se cambia por otra: si le falta el sello, se hace de nuevo cuando la cierre
      const hasTaken = taken.current?.hasSeal === hasSeal;
      if (!isQuiet() || (isCovered.current && taken.current && !hasTaken)) return void (timer = setTimeout(() => void prepare(), RETRY_MS));
      if (!hasTaken) {
        const ready = await make().catch(() => null);
        if (isGone) return;
        setFilm(null);
        keep(ready);
      }
      if (!paint.current || isStill()) return;
      const isFree = () => isCovered.current || isQuiet();
      const medal = taken.current?.hasSeal ? sealIn(root.current!) : null;
      const moving = await filmStory(root.current!, { ...drawn.current, paint: paint.current, medal, isFree, signal: gone.signal }).catch(() => null);
      if (!isGone) setFilm(moving);
    };
    let timer = setTimeout(() => void prepare(), PREPARE_MS);
    return () => {
      isGone = true;
      gone.abort();
      clearTimeout(timer);
    };
  }, [isLit, hasSeal, make, keep]);

  /** Son siempre las mismas: el sello no vuelve a caer porque se abra la historia. */
  const calls = useMemo(() => ({ onKnown: setHasSeal, onMove: (isMoving: boolean) => void (isSealMoving.current = isMoving), strike: () => paint.current?.strike() }), []);

  // Tapó el botón que se acababa de tocar: el foco pasa a lo que llegó, si la persona no está en otra parte de la página.
  useEffect(() => {
    const here = document.activeElement;
    if (here !== document.body && !here?.matches("#guia")) return;
    root.current?.querySelector<HTMLElement>(".glow-title, .glow-actions .boton")?.focus({ preventScroll: true });
  }, []);

  const share = async () => {
    if (!story) keep(await make().catch(() => null));
    isCovered.current = true;
    setOpen(true);
  };
  // La isla son cientos de piezas: no se arma de nuevo cuando la imagen y el video quedan listos.
  const isle = useMemo(() => <FlatMap look={look} places={places} inside={others} light="day" paperFlag />, [look, places, others]);

  const plate = nameOnPlate(words.name);
  const heading = eventOnCard(words.event);
  // La página tiene un solo título principal: el del final, o el nombre
  const Name = title ? "p" : "h1";
  const { ink, edge } = lettersOn(look.accent);
  const style = { ...eventColors(look), "--sky": sky[0], "--ink": ink, "--edge": edge, "--digits": numberSize(words.number.length), "--name": plate.size, "--heading": heading.size, "--plate": plateTop(plate.lines.length, Boolean(words.role)) } as CSSProperties;
  return (
    <div ref={root} className="glow" style={style} data-light={light} data-foot={foot ? "" : undefined}>
      <canvas className="glow-aura" aria-hidden="true" />
      {title && (
        <h1 className="glow-title" tabIndex={-1}>
          {title}
        </h1>
      )}
      <div className="glow-stage">
        <GlowFrame accent={look.accent} sky={sky} glow={glow} />
        <article className="glow-card" data-accent={look.accent}>
          <div className="glow-isle">{isle}</div>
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
            <Person seed={words.name} pose="wave" glow={4} />
          </div>
          <Name className="glow-name" data-dato>
            {plate.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
            {words.role && <small>{words.role}</small>}
          </Name>
          {seal?.({ ...calls, isCovered: isOpen })}
        </article>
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
