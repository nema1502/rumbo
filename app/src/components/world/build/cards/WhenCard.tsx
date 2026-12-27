"use client";
// Qué día y a qué hora. Se ofrecen tres fechas del día de la semana que más le conviene a ese tipo de evento.
import { useLang, useT } from "@/i18n/client.tsx";
import { suggestedDates } from "@/world/plan.ts";
import { TEMPLATE_WORLDS } from "@/world/templates.ts";
import type { WorldPlan } from "@/world/types.ts";
import { Chips, PickerChip } from "../fields.tsx";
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
  const { template, startsAtLocal } = plan;
  const day = dayOf(startsAtLocal);
  const time = timeOf(startsAtLocal);
  const change = (next: { day?: string; time?: string }) => {
    dispatch({ type: "write", change: { startsAtLocal: `${next.day ?? day}T${next.time ?? time}` } });
  };

  const days = suggestedDates(TEMPLATE_WORLDS[template].weekday, new Date(today));
  const dayChips = days.map((id) => ({ id, label: shortDay(lang, id), isOn: id === day }));
  const isOtherDay = !days.includes(day);
  const isOtherTime = !HOURS.some((hour) => hour.time === time);
  const hourChips = HOURS.map(({ id, time: at }) => ({
    id: at,
    isOn: at === time,
    label: (
      <>
        {t(`mundo.armar.cuando.${id}`)} <small>{clock(lang, at)}</small>
      </>
    ),
  }));

  return (
    <Card icon="calendar" title={t("mundo.armar.cuando.titulo")} onClose={() => dispatch({ type: "closeCard" })}>
      <Chips legend={t("mundo.armar.cuando.titulo")} isTitled kind="one" chips={dayChips} onPick={(id) => change({ day: id })}>
        <PickerChip
          type="date"
          name={t("mundo.armar.cuando.otroDia")}
          label={isOtherDay ? shortDay(lang, day) : t("mundo.armar.cuando.otroDia")}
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
          label={isOtherTime ? clock(lang, time) : t("mundo.armar.cuando.otraHora")}
          value={time}
          isOn={isOtherTime}
          onPick={(value) => change({ time: value })}
        />
      </Chips>
      {lastsMs !== null && <p className="build-note">{endSentence(t, lang, startsAtLocal, lastsMs)}</p>}
    </Card>
  );
}
