"use client";
// Lo que se comparte de la credencial encendida, armado recién cuando alguien lo pide: hasta que toca Compartir no se dibuja ni se
// codifica nada, porque la mayoría no comparte y en un celular justo ese trabajo caía justo cuando la credencial se prende.
//
// La ventana se abre en el acto. Primero sale la imagen, que ya se puede mandar, y mientras se la mira se hace el video, que ocupa su
// lugar. Siempre es un trabajo solo: se corta si se cierra la ventana o si se tapa la página, y al volver sigue por lo que faltaba.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { FinishId } from "./finish.ts";

/** La imagen, de quién es, si lleva la medalla y con qué acabado salió. */
export interface Story {
  sheet: HTMLCanvasElement;
  file: File;
  hasSeal: boolean;
  finish: FinishId;
  /** El personaje que armó, si armó uno. */
  character?: string | null;
  /** Es el afiche de fin de año (poster.ts). No tiene video: empezaría con la credencial, y no con él. */
  isPoster?: boolean;
}

export interface StoryMaker {
  /** Si esa imagen sigue siendo la de la credencial que se ve: el mismo acabado, y la medalla si la hay. */
  isCurrent(story: Story): boolean;
  picture(): Promise<Story>;
  /** Null si este celular no puede, o si se pidió menos movimiento: entonces se manda la imagen. */
  film(story: Story, signal: AbortSignal, onStep: (share: number) => void): Promise<File | null>;
}

export interface StoryInHand {
  isOpen: boolean;
  /** Null mientras se dibuja: es un momento. */
  story: Story | null;
  /** La imagen no salió: la ventana lo dice, y `open` la intenta de nuevo. */
  hasFailed: boolean;
  /** Null mientras se hace, y también si no se pudo. */
  film: File | null;
  isFilming: boolean;
  /** Donde se ve cuánto falta. Va por afuera de React: son casi doscientos cuadros, y la credencial tiene cientos de piezas. */
  meter: RefObject<SVGSVGElement | null>;
  open(): void;
  close(): void;
  /** Este celular no pudo abrir su propio video. */
  dropFilm(): void;
}

export function useStory(maker: StoryMaker): StoryInHand {
  const [isOpen, setOpen] = useState(false);
  const [isSeen, setSeen] = useState(true);
  const [story, setStory] = useState<Story | null>(null);
  const [hasFailed, setFailed] = useState(false);
  const [film, setFilm] = useState<File | null>(null);
  const [isFilming, setFilming] = useState(false);
  const meter = useRef<SVGSVGElement>(null);
  const made = useRef<{ story: Story; film?: File | null } | null>(null);
  const working = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const look = () => setSeen(!document.hidden);
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  useEffect(() => {
    if (!isOpen || !isSeen || hasFailed) return;
    const gone = new AbortController();
    const { signal } = gone;
    const work = async (): Promise<void> => {
      const now = (made.current ??= { story: await maker.picture() });
      if (signal.aborted) return;
      setStory(now.story);
      if (now.film !== undefined) return;
      setFilming(true);
      const film = await maker.film(now.story, signal, (share) => meter.current?.style.setProperty("--done", share.toFixed(3))).catch(() => null);
      if (signal.aborted) return;
      now.film = film;
      setFilm(film);
      setFilming(false);
    };
    // De a uno: el que se cortó suelta la placa y el codificador antes de que empiece otro
    working.current = working.current.then(() => (signal.aborted ? undefined : work())).catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => {
      gone.abort();
      setFilming(false);
    };
  }, [isOpen, isSeen, hasFailed, maker]);

  return {
    isOpen, story, hasFailed, film, isFilming, meter,
    open() {
      // Se mira solo al abrir: la que se está viendo no se cambia por otra, aunque recién llegue la medalla
      if (made.current && !maker.isCurrent(made.current.story)) {
        made.current = null;
        setStory(null);
        setFilm(null);
      }
      setFailed(false);
      setOpen(true);
    },
    close: () => setOpen(false),
    dropFilm: () => {
      if (made.current) made.current.film = null;
      setFilm(null);
    },
  };
}
