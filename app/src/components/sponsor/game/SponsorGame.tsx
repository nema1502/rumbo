"use client";
// El juego de /auspiciar entero: las escenas mientras se juega, el final cuando ya volvió la plata, y la escena de lo que no se pudo.
import { useCallback, useState } from "react";
import type { Deal } from "@/lib/sponsor/types.ts";
import type { WorldLook } from "@/world/types.ts";
import { GameEnd } from "./GameEnd.tsx";
import { GameScenes } from "./GameScenes.tsx";
import { GameTrouble } from "./GameTrouble.tsx";
import { coinsOf } from "./steps.ts";
import { useGame } from "./useGame.ts";

export function SponsorGame({ deal, look }: { deal: Deal; look: WorldLook }) {
  const { view, gesture, stuck, visitor, prepare, deposit, read, cheat, finish } = useGame(deal);
  const [hasSeenEnd, setSeenEnd] = useState(false);
  /** El juego que ya terminó y se dejó atrás para jugar otro: cada uno es un puesto distinto en la puerta. */
  const [leftBehind, setLeftBehind] = useState<number | null>(null);
  const onEnd = useCallback(() => setSeenEnd(true), []);

  if (stuck) {
    const coins = coinsOf(view.state, deal.maxPeople, Number(deal.perPerson)).filter(({ place }) => place === "jar");
    return <GameTrouble look={look} kind={stuck.kind} coins={coins} onAgain={stuck.again} />;
  }
  const isLeft = view.state?.phase === "closed" && view.state.station === leftBehind;
  const state = isLeft ? null : view.state;
  if (state?.phase === "closed" && hasSeenEnd) {
    const playAgain = () => {
      setLeftBehind(state.station);
      setSeenEnd(false);
      window.scrollTo(0, 0);
    };
    return <GameEnd deal={deal} look={look} state={state} onAgain={playAgain} />;
  }
  return (
    <GameScenes
      deal={deal}
      look={look}
      view={{ ...view, state }}
      gesture={gesture}
      visitor={visitor}
      onPrepare={prepare}
      onDeposit={() => void deposit()}
      onRead={(who) => void read(who)}
      onCheat={() => void cheat()}
      onFinish={() => void finish()}
      onEnd={onEnd}
    />
  );
}
