"use client";
// Qué día y a qué hora. Se ofrecen tres fechas del día de la semana que más le conviene a ese tipo de evento.
import type { ReactNode } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { DEFAULT_TIME_ZONE, placeOfZone } from "@/lib/zona.ts";
import { Icon } from "@/world/icons.tsx";
import { suggestedDates } from "@/world/plan.ts";
import { TEMPLATE_WORLDS } from "@/world/templates.ts";
import type { WorldPlan } from "@/world/types.ts";
import { Chips, PickerChip } from "../fields.tsx";
import { markFirstChange } from "../firstChange.ts";
import type { BuildAction } from "../state.ts";
import { HOURS, clock, dayOf, endSentence, shortDay, timeOf } from "../when.ts";
import { Card } from "./Card.tsx";

interface WhenCardProps {
  plan: WorldPlan;
  /** Hoy, en ISO. */
  today: string;
  /** Cuánto dura, en milisegundos, o null si no se sabe cuándo termina. */
  lastsMs: number | null;
  dispatch(action: BuildAction): void;
}

export function WhenCard({ plan, today, lastsMs, dispatch }: WhenCardProps) {
  const t = useT();
  const lang = useLang();
  const { template, startsAtLocal, timezone } = plan;
  const day = dayOf(startsAtLocal);
  const time = timeOf(startsAtLocal);
  const change = (next: { day?: string; time?: string }) => {
    dispatch({ type: "write", change: { startsAtLocal: `${next.day ?? day}T${next.time ?? time}` } });
    if (next.day !== undefined && next.day !== day) markFirstChange("date");
  };

  const days = suggestedDates(TEMPLATE_WORLDS[template].weekday, new Date(today));
  const dayChips = days.map((id) => ({ id, label: shortDay(lang, id), isOn: id === day }));
  const isOtherDay = !days.includes(day);
  const isOtherTime = !HOURS.some((hour) => hour.time === time);
  const hourChips = HOURS.map(({ id, icon, time: at }) => ({
    id: at,
    isOn: at === time,
    name: t(`mundo.armar.cuando.${id}`, { hora: clock(lang, at) }),
    label: (
      <WithIcon icon={icon}>
        <span data-dato>{clock(lang, at)}</span>
      </WithIcon>
    ),
  }));
  /** La hora del evento es la de su ciudad. Solo hace falta decirlo si no es la de siempre. */
  const zone = timezone === DEFAULT_TIME_ZONE ? null : t("mundo.armar.cuando.zona", { lugar: placeOfZone(timezone) });

  return (
    <Card icon="calendar" title={t("mundo.armar.cuando.titulo")} onClose={() => dispatch({ type: "closeCard" })}>
      <Chips legend={t("mundo.armar.cuando.titulo")} kind="one" chips={dayChips} onPick={(id) => change({ day: id })}>
        <PickerChip
          type="date"
          name={t("mundo.armar.cuando.otroDia")}
          label={<WithIcon icon="calendar">{isOtherDay ? shortDay(lang, day) : t("mundo.armar.cuando.otroDia")}</WithIcon>}
          value={day}
          min={dayOf(today)}
          isOn={isOtherDay}
          onPick={(value) => change({ day: value })}
        />
      </Chips>
      <Chips legend={t("mundo.armar.cuando.hora")} kind="one" chips={hourChips} onPick={(at) => change({ time: at })}>
        <PickerChip
          type="time"
          name={t("mundo.armar.cuando.otraHora")}
          label={<WithIcon icon="clock">{isOtherTime ? clock(lang, time) : t("mundo.armar.cuando.otraHora")}</WithIcon>}
          value={time}
          isOn={isOtherTime}
          onPick={(value) => change({ time: value })}
        />
      </Chips>
      {(lastsMs !== null || zone) && (
        <p className="build-note">
          {lastsMs !== null && endSentence(t, lang, startsAtLocal, lastsMs)} {zone}
        </p>
      )}
    </Card>
  );
}

function WithIcon({ icon, children }: { icon: "sun" | "dusk" | "moon" | "calendar" | "clock"; children: ReactNode }) {
  return (
    <span className="build-chip-pair">
      <Icon name={icon} />
      {children}
    </span>
  );
}
