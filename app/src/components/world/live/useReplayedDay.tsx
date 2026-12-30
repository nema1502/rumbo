// La escena de "El día otra vez": las horas de verdad de ese evento, contadas en un minuto. Es lo que mira quien no estuvo, quien
// auspicia y quien quiere saber cómo fue.
import { useCallback, useMemo } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate, sameDay } from "@/i18n/index.ts";
import { newYearOf } from "@/lib/medianoche.ts";
import type { LiveState } from "@/server/vivo.ts";
import type { Replay } from "@/world/replay.ts";
import type { ThemeId } from "@/world/types.ts";
import { useStill } from "@/world/useWorldEngine.ts";
import { DayPlayer } from "./DayPlayer.tsx";
import type { Scene } from "./scene.ts";
import { useReplayedMidnight } from "./useMidnight.ts";
import { usePlayer } from "./usePlayer.ts";

/** Cada cuántos segundos la isla recibe totales nuevos. Más seguido no se nota, y hace trabajar de más. */
const STEP_SECONDS = 0.5;
const HOUR = { hour: "2-digit", minute: "2-digit" } as const;

interface ReplayedDayOptions {
  /** El día, o null si todavía no se pidió. */
  replay: Replay | null;
  /** Se lo está mirando. */
  isOn: boolean;
  /** La isla ya está puesta. */
  isReady: boolean;
  event: LiveState["event"];
  theme: ThemeId;
  /** El evento sigue andando. */
  isRunning: boolean;
  onLeave(): void;
}

export function useReplayedDay({ replay, isOn, isReady, event, theme, isRunning, onLeave }: ReplayedDayOptions): Scene | null {
  const t = useT();
  const lang = useLang();
  const seconds = replay?.seconds ?? 0;
  const player = usePlayer({ seconds, isOn, isReady, isStill: useStill() });
  const step = player.isOver ? seconds : Math.floor(player.second / STEP_SECONDS) * STEP_SECONDS;
  const now = useMemo(() => replay?.at(step) ?? null, [replay, step]);
  const since = useCallback(() => replay?.sinceMidnight(player.now()) ?? null, [replay, player.now]);
  const midnight = useReplayedMidnight({ event, since, second: player.second });
  const { startsAt, endsAt, timezone } = event;
  const crossesYear = useMemo(() => newYearOf({ startsAt, endsAt, timezone }) !== null, [startsAt, endsAt, timezone]);
  if (!replay || !now) return null;

  const clock = replay.clockAt(player.second);
  // En una hackatón de dos días, la hora sola no dice de cuál es.
  const isOneDay = sameDay(replay.clockAt(0), replay.clockAt(seconds), timezone);
  const time = formatDate(lang, new Date(clock).toISOString(), timezone, isOneDay ? HOUR : { weekday: "short", ...HOUR });
  return {
    kind: "day",
    isFinished: player.isOver || now.world.ended,
    now,
    clock,
    time,
    intro: t("mundo.vivo.cinta.dia"),
    idle: null,
    status: null,
    notice: null,
    midnight,
    day: player,
    controls: <DayPlayer replay={replay} player={player} theme={theme} time={time} isRunning={isRunning} hides={crossesYear} onLeave={onLeave} />,
  };
}
