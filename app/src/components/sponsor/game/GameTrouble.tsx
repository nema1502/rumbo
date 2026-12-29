"use client";
// Algo no se pudo: sin señal, la red lenta o la plata de prueba de hoy, terminada. También es una escena, con un botón para seguir desde
// donde quedó. Lo que ya estaba en la red sigue ahí, y se ve: el frasco, con sus monedas.
import { useEffect, useRef } from "react";
import { Dial } from "@/components/scene/Dial.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import { Coin, type Flights } from "./Coins.tsx";
import { Jar } from "./Jar.tsx";
import type { PlacedCoin, Trouble } from "./steps.ts";
import "../pool.css";
import "./game.css";

interface GameTroubleProps {
  look: WorldLook;
  kind: Trouble;
  /** Las monedas que están en el frasco. */
  coins?: readonly PlacedCoin[];
  /** El evento de muestra de este servidor, para quien no puede jugar ahora. Null si no lo tiene. */
  sample: string | null;
  /** Seguir desde donde quedó. Sin esto, el juego no se puede jugar ahora. */
  onAgain?: () => void;
}

/** Con estas no hay cómo seguir en este momento: se ofrece un evento para mirar. */
const isDeadEnd = (kind: Trouble): boolean => kind === "full" || kind === "over";

export function GameTrouble({ look, kind, coins = [], sample, onAgain }: GameTroubleProps) {
  const t = useT();
  const flights: Flights = useRef(new Map<number, DOMRect>());
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const action =
    isDeadEnd(kind) || !onAgain ? (
      <BotonEnlace href={sample ?? "/eventos"} prefetch={false}>
        {t(sample ? "auspiciar.falla.muestra" : "nav.eventos")}
      </BotonEnlace>
    ) : (
      <Boton onClick={kind === "changed" ? () => location.reload() : onAgain}>{t(kind === "changed" ? "auspiciar.falla.empezar" : "auspiciar.falla.seguir")}</Boton>
    );
  return (
    <Scene tone="night" look={look} className="pool-offline game game-trouble" action={action}>
      <SceneBar aside={t("auspiciar.prueba")} />
      {coins.length > 0 ? (
        <Jar label={t("auspiciar.frasco", { n: coins.length })} turns={0}>
          {coins.map((coin) => (
            <Coin key={coin.id} coin={coin} flights={flights} />
          ))}
        </Jar>
      ) : (
        <Dial lights={[]} needle="search" />
      )}
      <h1 ref={title} tabIndex={-1} role="alert">
        {t(`auspiciar.falla.${kind}.titulo`)}
      </h1>
      <p>{t(`auspiciar.falla.${kind}.texto`)}</p>
    </Scene>
  );
}
