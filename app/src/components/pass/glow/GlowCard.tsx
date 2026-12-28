"use client";
// El final: la credencial encendida, sin el QR, con el número de la persona en el medio, su isla y su personaje. Es lo que se
// comparte. El dibujo está completo sin la placa de video; si el celular puede, la luz se le suma encima (glow.ts), y recién acá se
// carga lo que hace falta para eso. Viene en tres acabados (finish.ts): al tocar otro da una vuelta entera y vuelve cambiada.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { BrowserTint } from "@/components/aura/BrowserTint.tsx";
import { Person } from "@/components/aura/Person.tsx";
import { isStill, tick } from "@/components/aura/camera.ts";
import { eventColors } from "@/components/aura/event-colors.ts";
import { useT } from "@/i18n/client.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import type { OptionalPlaceId, WorldLook } from "@/world/types.ts";
import type { Glow } from "../day.ts";
import { filmStory } from "./film.ts";
import { dressOf, keepFinish, keptFinish, type FinishId } from "./finish.ts";
import { FinishPicker } from "./FinishPicker.tsx";
import "./glow.css";
import { mountGlow, type GlowHandle } from "./glow.ts";
import { GlowFrame, GlowGround } from "./GlowFrame.tsx";
import { eventOnCard, nameOnPlate, numberSize } from "./layout.ts";
import { paintStory, storyFile, type StoryWords } from "./story.ts";
import { StoryDialog } from "./StoryDialog.tsx";
import { turnOver } from "./turn.ts";

/** La imagen, y después el video, se arman un rato después de que todo quedó quieto: así ya están cuando los piden. */
const PREPARE_MS = 1800;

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
}

export function GlowCard({ look, places, others, place, hour, glow, words, lead, title, action, foot }: GlowCardProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const paint = useRef<GlowHandle | null>(null);
  const [story, setStory] = useState<{ sheet: HTMLCanvasElement; file: File } | null>(null);
  const [film, setFilm] = useState<File | null>(null);
  const [isOpen, setOpen] = useState(false);
  /** Con la historia abierta la credencial queda tapada, y el video ya no espera a que esté quieta. */
  const isCovered = useRef(false);
  /** El que tocó, y el que tiene puesto: cambia recién cuando la credencial está de canto. */
  const [picked, setPicked] = useState<FinishId>(keptFinish);
  const [worn, setWorn] = useState(picked);
  const [isTurning, setTurning] = useState(false);
  const turning = useRef<Promise<void> | null>(null);
  /** La luz ya está puesta, o ya se sabe que este celular no puede. */
  const [isReady, setReady] = useState(false);
  const dress = useMemo(() => dressOf(worn, hour, look.accent), [worn, hour, look.accent]);
  const isleOf = (finish: FinishId) => dressOf(finish, hour, look.accent).isle;
  // Lo que se pinta no cambia mientras está a la vista: se toma lo que había al abrirla. Lo único que cambia es el acabado.
  const drawn = useRef({ look, place, glow, words });
  const wears = useRef(dress);
  wears.current = dress;

  const make = useCallback(async () => {
    const sheet = await paintStory(root.current!, { ...drawn.current, dress: wears.current, paint: paint.current });
    return { sheet, file: await storyFile(sheet) };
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

  useEffect(() => {
    if (picked === worn || isTurning || !isReady) return;
    const next = dressOf(picked, hour, look.accent);
    const change = () => {
      flushSync(() => setWorn(picked));
      paint.current?.wear(next);
    };
    setTurning(true);
    turning.current = (paint.current?.prepare(next) ?? Promise.resolve())
      .then(async () => {
        const card = root.current?.querySelector<HTMLElement>(".glow-card");
        if (!card) return;
        if (isStill()) return change();
        const spin = turnOver(card, () => (tick(), change()));
        paint.current?.follow(spin);
        await spin.finished;
      })
      .catch(() => undefined)
      .then(() => setTurning(false));
  }, [picked, worn, isTurning, isReady, hour, look.accent]);

  // La imagen y el video son del acabado que tiene puesto: si lo cambia, los que había ya no sirven.
  useEffect(() => {
    if (!isReady || isTurning) return;
    const gone = new AbortController();
    const { signal } = gone;
    const prepare = async () => {
      if (signal.aborted) return;
      if (paint.current && !paint.current.isResting()) return void (timer = setTimeout(() => void prepare(), 500));
      const ready = await make().catch(() => null);
      if (signal.aborted) return;
      setStory(ready);
      if (!paint.current || isStill()) return;
      const isFree = () => isCovered.current || Boolean(paint.current?.isResting());
      const moving = await filmStory(root.current!, { ...drawn.current, dress: wears.current, paint: paint.current, isFree, signal }).catch(() => null);
      if (!signal.aborted) setFilm(moving);
    };
    let timer = setTimeout(() => void prepare(), PREPARE_MS);
    return () => {
      gone.abort();
      clearTimeout(timer);
      setStory(null);
      setFilm(null);
    };
  }, [make, worn, isReady, isTurning]);

  // Tapó el botón que se acababa de tocar: el foco pasa a lo que llegó, si la persona no está en otra parte de la página.
  useEffect(() => {
    const here = document.activeElement;
    if (here !== document.body && !here?.matches("#guia")) return;
    root.current?.querySelector<HTMLElement>(".glow-title, .glow-actions .boton")?.focus({ preventScroll: true });
  }, []);

  const share = async () => {
    // En plena vuelta, espera a que termine: se comparte la que eligió
    await turning.current;
    if (!story) setStory(await make().catch(() => null));
    isCovered.current = true;
    setOpen(true);
  };
  // La isla son cientos de piezas: no se arma de nuevo cuando la imagen y el video quedan listos. La otra, la de noche o la de día, se
  // dibuja recién cuando la persona toca un acabado que la lleva.
  const [wornIsle, nextIsle] = [dress.isle, isleOf(picked)];
  const isles = useMemo(
    () => [...new Set([wornIsle, nextIsle])].sort().map((light) => (
      <div key={light} className="glow-isle" data-light={light} data-worn={light === wornIsle ? "" : undefined}>
        <FlatMap look={look} places={places} inside={others} light={light} paperFlag />
      </div>
    )),
    [look, places, others, wornIsle, nextIsle],
  );

  const plate = nameOnPlate(words.name);
  // La página tiene un solo título principal: el del final, o el nombre
  const Name = title ? "p" : "h1";
  const { sky, light, ink, edge, tag, stamp } = dress;
  const style = {
    ...eventColors(look), "--sky": sky[0], "--ink": ink, "--edge": edge, "--stamp": stamp[1], "--tag": tag.paper, "--on-tag": tag.ink, "--tag-line": tag.line,
    ...Object.fromEntries(sky.map((shade, i) => [`--sky-${i}`, shade])), "--digits": numberSize(words.number.length), "--name": plate.size, "--event-name": eventOnCard(words.event).size,
  } as CSSProperties;
  return (
    <div ref={root} className="glow" style={style} data-light={light} data-finish={worn} data-foot={foot ? "" : undefined}>
      <BrowserTint day={sky[0]} night={sky[0]} />
      <canvas className="glow-aura" aria-hidden="true" />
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
          <p className="glow-event" data-dato>{words.event}</p>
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
        </article>
        <FinishPicker picked={picked} accent={look.accent} hour={hour} onPick={(finish) => (keepFinish(finish), setPicked(finish))} />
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
