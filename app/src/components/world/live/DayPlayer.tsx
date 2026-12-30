"use client";
// La línea de "El día otra vez": la barra del día, para arrastrar, y cada momento con su nombre justo abajo de donde pasó. Se
// toca un momento y se va ahí.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";
import { placeIcon } from "@/world/places.ts";
import type { MomentId, Replay } from "@/world/replay.ts";
import type { ThemeId } from "@/world/types.ts";
import { layMoments } from "./moments.ts";
import { SoundInBar } from "./SoundButton.tsx";
import type { Player } from "./usePlayer.ts";
import { useIdle } from "./useQuietScreen.ts";

interface DayPlayerProps {
  replay: Replay;
  player: Player;
  theme: ThemeId;
  /** La hora que era en el segundo de ahora, ya escrita. */
  time: string;
  /** El evento sigue: al salir se vuelve a lo que está pasando. */
  isRunning: boolean;
  /** Se va sola cuando nadie mueve el ratón, para que se vea la noche entera. En pausa y al terminar, se queda. */
  hides: boolean;
  onLeave(): void;
}

function momentIcon(id: MomentId, theme: ThemeId): IconName {
  if (id === "end") return "flag";
  if (id === "midnight") return "star";
  return placeIcon(id === "doors" ? "gate" : id, theme);
}
/** Un momento es el de ahora desde un poco antes: se salta ahí para verlo pasar. */
const ALMOST_SECONDS = 1.5;

export function DayPlayer({ replay: { seconds, moments }, player, theme, time, isRunning, hides, onLeave }: DayPlayerProps) {
  const t = useT();
  const isIdle = useIdle();
  const { second, isPlaying, isOver, toggle, seek, jump } = player;
  const [track, width] = useWidth();
  const current = moments.filter((moment) => moment.second - ALMOST_SECONDS <= second).at(-1)?.id;
  const action = t(`mundo.vivo.dia.${isOver ? "deNuevo" : isPlaying ? "pausar" : "seguir"}`);
  const leave = t(isRunning ? "mundo.vivo.dia.salir" : "mundo.vivo.cerrar");
  const share = (at: number) => `${(at / seconds) * 100}%`;
  const names = layMoments(moments.map((moment) => (moment.second / seconds) * width));
  return (
    <section className="live-player" aria-label={t("mundo.vivo.dia")} data-hidden={(hides && isIdle && isPlaying && !isOver) || undefined}>
      <button type="button" className="live-play" onClick={toggle} aria-label={action} title={action} data-arrive>
        <Icon name={isOver ? "replay" : isPlaying ? "pause" : "play"} />
      </button>
      <div className="live-track" ref={track}>
        <i style={{ width: share(second) }} />
        <input
          type="range"
          min={0}
          max={seconds}
          step={0.5}
          value={second}
          onChange={(event) => seek(event.target.valueAsNumber)}
          aria-label={t("mundo.vivo.dia.momento")}
          aria-valuetext={time}
        />
        <ul>
          {moments.map(({ id, second: at, from }, i) => (
            <li key={id} style={{ left: share(at) }} data-past={at <= second || undefined}>
              <button
                type="button"
                aria-label={t(`mundo.vivo.dia.${id}`)}
                aria-current={current === id || undefined}
                style={{ translate: `${names[i]!.aside}px` }}
                onClick={() => jump(at, from)}
              >
                {names[i]!.isTight ? <Icon name={momentIcon(id, theme)} /> : <span>{t(`mundo.vivo.dia.${id}`)}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <SoundInBar />
      <button type="button" className="live-leave" onClick={onLeave} aria-label={leave} title={leave}>
        <Icon name="close" />
      </button>
    </section>
  );
}

/** Cuánto mide un elemento, en píxeles. */
function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const element = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  return [element, width];
}
