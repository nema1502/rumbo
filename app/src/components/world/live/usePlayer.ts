// El reloj de "El día otra vez": corre, se pausa y salta, como un video. Empieza cuando la isla ya se ve: con una red lenta, el
// minuto se iba sin que nadie viera entrar a la primera persona.
import { useCallback, useEffect, useRef, useState } from "react";

/** Cada cuánto avanza. La barra se mueve suave igual: de eso se ocupa la hoja de estilos. */
const TICK_MS = 250;
/** Se salta un poco antes de cada momento, para verlo pasar. */
const RUN_UP_SECONDS = 1;

interface PlayerOptions {
  /** Cuánto dura. */
  seconds: number;
  /** Se está mirando el día. Cada vez que se entra, empieza desde el principio. */
  isOn: boolean;
  /** La isla ya está puesta. */
  isReady: boolean;
  /** Quien pidió menos movimiento ve el día ya terminado y lo recorre a mano, de un momento a otro. */
  isStill: boolean;
}

export interface Player {
  second: number;
  /** El segundo de este instante, con decimales: `second` avanza de a saltos. */
  now(): number;
  isPlaying: boolean;
  /** Corre de verdad: ya se ve la isla, no está en pausa y no terminó. */
  isRunning: boolean;
  /** Llegó al final. */
  isOver: boolean;
  /** Arranca, se pausa o, si había terminado, vuelve a empezar. */
  toggle(): void;
  /** Lleva la barra a ese segundo. Sigue andando, o quieta, como estaba. */
  seek(second: number): void;
  /** Va a un momento del día y sigue desde ahí. `from` es desde dónde hay que mirarlo, si no es desde un poco antes. */
  jump(second: number, from?: number): void;
}

export function usePlayer({ seconds, isOn, isReady, isStill }: PlayerOptions): Player {
  const [second, setSecond] = useState(0);
  const [isPlaying, setPlaying] = useState(true);
  const isOver = second >= seconds;

  // Que se pidió menos movimiento se sabe recién en el navegador: por eso también se mira después.
  const entry = `${isOn} ${isStill} ${seconds}`;
  const [entered, setEntered] = useState("");
  if (entry !== entered) {
    setEntered(entry);
    setSecond(isStill ? seconds : 0);
    setPlaying(!isStill);
  }

  useEffect(() => {
    if (!isOn || !isReady || !isPlaying) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - last) / 1000;
      last = now;
      if (!document.hidden) setSecond((before) => Math.min(seconds, before + elapsed));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isOn, isReady, isPlaying, seconds]);
  useEffect(() => {
    if (isOver) setPlaying(false);
  }, [isOver]);

  const isRunning = isOn && isReady && isPlaying && !isOver;
  const last = useRef({ second: 0, at: 0, isRunning: false });
  useEffect(() => {
    last.current = { second, at: performance.now(), isRunning };
  }, [second, isRunning]);
  const now = useCallback(() => {
    const { second: from, at, isRunning: runs } = last.current;
    return runs ? Math.min(seconds, from + Math.min(TICK_MS * 2, performance.now() - at) / 1000) : from;
  }, [seconds]);

  const seek = (to: number) => setSecond(Math.max(0, Math.min(seconds, to)));
  return {
    second,
    now,
    isPlaying,
    isRunning,
    isOver,
    seek,
    toggle: () => {
      if (isOver) seek(0);
      setPlaying(isOver || !isPlaying);
    },
    jump: (to, from = to - RUN_UP_SECONDS) => {
      if (isStill) return seek(to);
      seek(from);
      setPlaying(true);
    },
  };
}
