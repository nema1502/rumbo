// La cinta andando: recibe lo que va pasando y cambia de línea cuando toca (tape.ts dice cuándo).
import { useCallback, useEffect, useState } from "react";
import { hear, startTape, turn, type Tape, type TapeLine } from "./tape.ts";

/** Empieza con `headline`, y vuelve a empezar cada vez que cambia: al abrir la pantalla, al repetir el día, al terminar. */
export function useTape(headline: string): { tape: Tape; say(line: TapeLine): void } {
  const [tape, setTape] = useState(() => startTape(headline));
  const [started, setStarted] = useState(headline);
  if (started !== headline) {
    setStarted(headline);
    setTape(startTape(headline));
  }

  const { next, until } = tape;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => setTape((now) => turn(now, Date.now())), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [next, until]);

  const say = useCallback((line: TapeLine) => setTape((now) => hear(now, line, Date.now())), []);
  return { tape, say };
}
