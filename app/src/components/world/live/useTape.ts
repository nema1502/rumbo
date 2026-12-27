// La cinta andando: recibe lo que va pasando, y cada línea se va cuando le toca (tape.ts dice cuándo).
import { useCallback, useEffect, useState } from "react";
import { hear, startTape, turn, type Tape, type TapeLine } from "./tape.ts";

/** Empieza callada y vuelve a empezar cuando cambia `intro`, que se dice solo en voz alta: al abrir, o al repetir el día. */
export function useTape(intro: string): { tape: Tape; say(line: TapeLine): void } {
  const [tape, setTape] = useState(() => startTape(intro));
  const [started, setStarted] = useState(intro);
  if (started !== intro) {
    setStarted(intro);
    setTape(startTape(intro));
  }

  const { line, until } = tape;
  useEffect(() => {
    if (!line) return;
    const timer = setTimeout(() => setTape((now) => turn(now, Date.now())), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [line, until]);

  const say = useCallback((next: TapeLine) => setTape((now) => hear(now, next, Date.now())), []);
  return { tape, say };
}
