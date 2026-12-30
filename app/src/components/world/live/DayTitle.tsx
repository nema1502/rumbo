"use client";
// "El día otra vez" de una noche que cruzó el año se abre como una puerta: negro y el nombre de la fiesta en oro, dos golpes, y una
// raya de luz parte lo negro en dos hojas que se corren. Atrás está la isla, con todos esperando. Ocupa los tres segundos quietos con
// que ya empezaba el día (OPENING, en replay.ts), así que no le agrega ni uno.
import { useMemo, useState, type CSSProperties } from "react";
import { useLang } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import { newYearOf, type EventTimes } from "@/lib/medianoche.ts";
import { useStill } from "@/world/useWorldEngine.ts";
import type { Player } from "./usePlayer.ts";
import "./day-title.css";

/** Cuándo termina de abrirse: ahí la primera persona pisa el puente. */
const OPENS_BY = 3;

interface DayTitleProps {
  /** Se dice la ciudad, y nunca el lugar: en una casa es el domicilio de alguien. */
  event: EventTimes & { name: string; place: string };
  player: Player;
}

export function DayTitle({ event: { startsAt, endsAt, timezone, name, place }, player }: DayTitleProps) {
  const crosses = useMemo(() => newYearOf({ startsAt, endsAt, timezone }) !== null, [startsAt, endsAt, timezone]);
  const isStill = useStill();
  // Si alguien lleva la línea para atrás, la puerta empieza de nuevo desde ahí.
  const [seen, setSeen] = useState({ second: player.second, jumps: 0 });
  if (player.second !== seen.second) {
    const isJump = player.second < seen.second || player.second > seen.second + 1;
    setSeen({ second: player.second, jumps: seen.jumps + Number(isJump) });
  }
  if (!crosses || isStill || player.second >= OPENS_BY) return null;
  return <Doors key={seen.jumps} name={name} place={place} startsAt={startsAt} timezone={timezone} player={player} />;
}

function Doors({ name, place, startsAt, timezone, player }: { name: string; place: string; startsAt: string; timezone: string; player: Player }) {
  const lang = useLang();
  // Se puede volver al principio con la barra: las hojas entran donde irían.
  const [late] = useState(() => player.now());
  const date = formatDate(lang, startsAt, timezone, { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="day-title" style={{ "--late": `${-late}s` } as CSSProperties} data-waits={!player.isRunning || undefined} aria-hidden="true">
      <i />
      <i />
      <p data-dato>
        <strong>{name}</strong>
        <span>{[place, date].filter(Boolean).join(", ")}</span>
      </p>
    </div>
  );
}
