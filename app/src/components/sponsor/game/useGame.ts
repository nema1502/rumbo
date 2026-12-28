"use client";
// El juego de /auspiciar, del lado de la pantalla: qué se está haciendo, quién llega y qué falló. Las llaves, las firmas y la red están
// en lib/sponsor/game.ts; en qué escena va, en steps.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { msUntilNextWindow } from "@/lib/qr-codec.ts";
import { SponsorFailed, createGame, type Game, type GameView, type Visitor } from "@/lib/sponsor/game.ts";
import type { Deal } from "@/lib/sponsor/types.ts";
import { troubleOf, type Gesture, type Trouble } from "./steps.ts";

/** Lo que no se pudo, y cómo seguir desde ahí. */
export interface Stuck {
  kind: Trouble;
  again(): void;
}

const NOT_YET: GameView = { state: null, doing: null, isUnsaved: false };

export function useGame(deal: Deal) {
  const game = useRef<Game>(null);
  const isPrepared = useRef(false);
  const [view, setView] = useState(NOT_YET);
  const [gesture, setGesture] = useState<Gesture>(null);
  const [stuck, setStuck] = useState<Stuck | null>(null);
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [isHalf, setHalf] = useState(false);

  /** Hace algo y, si no se pudo, deja cómo seguir. Repetirlo sigue desde donde quedó: nunca pone la plata dos veces. */
  const attempt = useCallback(async (what: (own: Game) => Promise<unknown>, as: Gesture = null): Promise<void> => {
    if (!game.current) return;
    setStuck(null);
    if (as) setGesture(as);
    try {
      await what(game.current);
    } catch (error) {
      setStuck({ kind: troubleOf(error instanceof SponsorFailed ? error.error : "network"), again: () => void attempt(what, as) });
    } finally {
      if (as) setGesture(null);
    }
  }, []);

  useEffect(() => {
    const own = createGame({ deal, onChange: (now) => game.current === own && setView(now) });
    game.current = own;
    void attempt(async () => {
      await own.resume();
      if (game.current === own) setHalf(own.view.state?.phase === "signing");
    });
    void own.warmUp();
    return () => {
      game.current = null;
    };
  }, [deal, attempt]);

  // Lo que muestra el celular de quien llega cambia cada veinte segundos, como el de cualquier credencial.
  const coming = view.state?.phase === "open" ? view.state.arriving[0]?.person : undefined;
  useEffect(() => {
    if (coming === undefined) return;
    let isHere = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      const who = await game.current?.next().catch(() => null);
      if (!isHere) return;
      if (who) setVisitor(who);
      timer = setTimeout(() => void look(), msUntilNextWindow(Date.now()));
    };
    void look();
    return () => {
      isHere = false;
      clearTimeout(timer);
    };
  }, [coming]);

  return {
    view,
    gesture,
    stuck,
    /** Al abrir la página, la plata estaba a medio poner: no se vuelve a pedir, se sigue. */
    isHalf,
    /** Quien está en la puerta ahora. */
    visitor: visitor && visitor.person === coming ? visitor : null,
    /** Con el primer toque en el dibujo: su cuenta se crea mientras mira, y poner la plata tarda menos. Una vez por juego. */
    prepare: () => {
      if (!isPrepared.current) void game.current?.prepare();
      isPrepared.current = true;
    },
    deposit: () => attempt((own) => own.deposit(), "deposit"),
    read: (who: Visitor) => attempt((own) => own.read(who)),
    cheat: () => attempt((own) => own.cheat(), "cheat"),
    finish: () => {
      isPrepared.current = false;
      setHalf(false);
      return attempt((own) => own.finish(), "finish");
    },
  };
}
