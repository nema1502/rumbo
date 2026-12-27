// El reloj de "El día otra vez": corre, se pausa y salta, como un video.
import { useEffect, useState } from "react";

/** Cada cuánto avanza. La barra se mueve suave igual: de eso se ocupa la hoja de estilos. */
const TICK_MS = 250;
/** Se salta un poco antes de cada momento, para verlo pasar. */
const RUN_UP_SECONDS = 1;

export interface Player {
  second: number;
  playing: boolean;
  /** Llegó al final. */
  over: boolean;
  /** Arranca, se pausa o, si había terminado, vuelve a empezar. */
  toggle(): void;
  /** Lleva la barra a ese segundo. Sigue andando, o quieta, como estaba. */
  seek(second: number): void;
  /** Va a un momento del día y sigue desde ahí. */
  jump(second: number): void;
}

/** Con `still`, quien pidió menos movimiento ve el día ya terminado y lo recorre a mano, de un momento a otro. */
export function usePlayer(seconds: number, still: boolean): Player {
  const [second, setSecond] = useState(0);
  const [playing, setPlaying] = useState(true);
  const over = second >= seconds;

  useEffect(() => {
    if (!still) return;
    setPlaying(false);
    setSecond(seconds);
  }, [still, seconds]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - last) / 1000;
      last = now;
      if (!document.hidden) setSecond((before) => Math.min(seconds, before + elapsed));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, seconds]);
  useEffect(() => {
    if (over) setPlaying(false);
  }, [over]);

  const seek = (to: number) => setSecond(Math.max(0, Math.min(seconds, to)));
  return {
    second,
    playing,
    over,
    seek,
    toggle: () => {
      if (over) seek(0);
      setPlaying(over || !playing);
    },
    jump: (to) => {
      if (still) return seek(to);
      seek(to - RUN_UP_SECONDS);
      setPlaying(true);
    },
  };
}
