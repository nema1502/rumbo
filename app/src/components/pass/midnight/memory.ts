// Lo que este celular recuerda de sus doce, para que no salten dos veces. Y para que nunca le cuesten el QR a nadie: si la página se cayó
// mientras las pintaba, o si ya las abrió dos veces, no se intenta más, y la credencial queda como siempre.
import type { Store } from "../../../lib/browser-store.ts";

interface Kept {
  /** Cuántas veces se abrieron. */
  opened: number;
  /** Se empezó a pintar y no se terminó. */
  isPainting?: boolean;
  /** Ya las vio, o las cerró. */
  isDone?: boolean;
}

/** Si se recarga la página a la mitad, puede entrar una vez más donde va. */
const MOST = 2;

export interface TwelveMemory {
  /** Si todavía le toca. */
  isDue(): boolean;
  painting(isOn: boolean): void;
  opened(): void;
  done(): void;
}

/** `store`: null en un ensayo, que se puede repetir. */
export function twelveMemory(store: Store | null, passId: string, year: number): TwelveMemory {
  const key = `rumbo.doce.${year}.${passId}`;
  let kept: Kept = { opened: 0 };
  try {
    const text = store?.getItem(key);
    if (text) kept = JSON.parse(text) as Kept;
  } catch {
    /* no deja leer, o no se entiende: vale para esta vez */
  }
  const wasCut = kept.isPainting === true;
  const write = (change: Partial<Kept>) => {
    kept = { ...kept, ...change };
    try {
      store?.setItem(key, JSON.stringify(kept));
    } catch {
      /* en una ventana privada vale para esta vez */
    }
  };
  return {
    isDue: () => !wasCut && !kept.isDone && kept.opened < MOST,
    painting: (isPainting) => write({ isPainting }),
    opened: () => write({ opened: kept.opened + 1 }),
    done: () => write({ isDone: true }),
  };
}
