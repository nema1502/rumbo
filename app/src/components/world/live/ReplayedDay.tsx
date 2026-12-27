"use client";
// "El día otra vez": la misma pantalla en vivo, con las horas de verdad de ese evento contadas en un minuto. Es lo que mira
// quien no estuvo, quien auspicia y quien quiere saber cómo fue.
import { useMemo } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount, formatDate, sameDay } from "@/i18n/index.ts";
import { Icon } from "@/world/icons.tsx";
import type { Replay } from "@/world/replay.ts";
import { useStill } from "@/world/useWorldEngine.ts";
import { DayPlayer } from "./DayPlayer.tsx";
import { LiveIsland, type LiveIslandProps } from "./LiveIsland.tsx";
import { usePlayer } from "./usePlayer.ts";

/** Cada cuántos segundos la isla recibe totales nuevos. Más seguido no se nota, y hace trabajar de más. */
const STEP_SECONDS = 0.5;

interface ReplayedDayProps extends Pick<LiveIslandProps, "event" | "capacity" | "island" | "wall"> {
  replay: Replay;
  /** El evento sigue andando. */
  isRunning: boolean;
  onLeave(): void;
}

export function ReplayedDay({ replay, isRunning, onLeave, ...screen }: ReplayedDayProps) {
  const t = useT();
  const lang = useLang();
  const player = usePlayer(replay.seconds, useStill());
  const step = player.over ? replay.seconds : Math.floor(player.second / STEP_SECONDS) * STEP_SECONDS;
  const now = useMemo(() => replay.at(step), [replay, step]);
  const clock = replay.clockAt(player.second);
  const { timezone } = screen.event;
  // En una hackatón de dos días, la hora sola no dice de cuál es.
  const oneDay = sameDay(replay.clockAt(0), replay.clockAt(replay.seconds), timezone);
  const parts = { hour: "2-digit", minute: "2-digit" } as const;
  const time = formatDate(lang, new Date(clock).toISOString(), timezone, oneDay ? parts : { weekday: "short", ...parts });

  const { entered, registered } = now.world;
  const howItWent = t("mundo.vivo.dia.asiQuedo", { n: formatAmount(lang, entered), total: formatAmount(lang, registered) });
  const soFar = player.playing ? t("mundo.vivo.dia.empieza") : t("mundo.vivo.dia.asiIba", { hora: time });

  return (
    <LiveIsland
      {...screen}
      now={now}
      clock={clock}
      time={time}
      headline={player.over ? howItWent : soFar}
      status={
        <span className="live-chip" data-tone="day">
          <Icon name="replay" />
          {t("mundo.vivo.dia")}
        </span>
      }
    >
      <DayPlayer replay={replay} player={player} time={time} isRunning={isRunning} onLeave={onLeave} />
    </LiveIsland>
  );
}
