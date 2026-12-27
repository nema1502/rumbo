"use client";
// La línea de "El día otra vez": la barra del día con su hora, para arrastrar, y un botón por cada momento para saltar ahí.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import type { Replay } from "@/world/replay.ts";
import type { Player } from "./usePlayer.ts";

interface DayPlayerProps {
  replay: Replay;
  player: Player;
  /** La hora que era en el segundo de ahora, ya escrita. */
  time: string;
  /** El evento sigue: al salir se vuelve a lo que está pasando. */
  isRunning: boolean;
  onLeave(): void;
}

/** Un momento es el de ahora desde un poco antes: se salta ahí para verlo pasar. */
const ALMOST_SECONDS = 1.5;

export function DayPlayer({ replay: { seconds, moments }, player, time, isRunning, onLeave }: DayPlayerProps) {
  const t = useT();
  const { second, playing, over, toggle, seek, jump } = player;
  const current = moments.findLast((moment) => moment.second - ALMOST_SECONDS <= second)?.id;
  const action = over ? "deNuevo" : playing ? "pausar" : "seguir";
  const share = (at: number) => `${(at / seconds) * 100}%`;
  return (
    <section className="live-player" aria-label={t("mundo.vivo.dia")}>
      <button type="button" className="live-play" onClick={toggle} data-arrive>
        <Icon name={over ? "replay" : playing ? "pause" : "play"} />
        <span>{t(`mundo.vivo.dia.${action}`)}</span>
      </button>
      <div className="live-day">
        <div className="live-track">
          <i style={{ width: share(second) }} />
          {moments.map(({ id, second: at }) => (
            <b key={id} style={{ left: share(at) }} />
          ))}
          <input
            type="range"
            min={0}
            max={seconds}
            step={0.5}
            value={second}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label={t("mundo.vivo.dia.momento")}
            aria-valuetext={time}
          />
        </div>
        <ul className="live-moments">
          {moments.map(({ id, second: at }) => (
            <li key={id}>
              <button type="button" aria-current={current === id || undefined} onClick={() => jump(at)}>
                {t(`mundo.vivo.dia.${id}`)}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <button type="button" className="live-leave" onClick={onLeave}>
        <Icon name="close" />
        <span>{t(isRunning ? "mundo.vivo.dia.salir" : "mundo.vivo.cerrar")}</span>
      </button>
    </section>
  );
}
