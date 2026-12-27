"use client";
// Cuánta gente entra. Cada figura del aro es un lugar: al cambiar el número se las ve llegar o irse.
import { useT } from "@/i18n/client.tsx";
import type { WorldPlan } from "@/world/types.ts";
import { Chips, Stepper } from "../fields.tsx";
import { CAPACITY_CHIPS, CAPACITY_RANGE, type BuildAction } from "../state.ts";
import { Card } from "./Card.tsx";
import { HelpersTip } from "./HelpersTip.tsx";

export function PeopleCard({ plan, dispatch }: { plan: WorldPlan; dispatch(action: BuildAction): void }) {
  const t = useT();
  const { capacity } = plan;
  const change = (value: number) => dispatch({ type: "setCapacity", capacity: value });
  const chips = CAPACITY_CHIPS.map((value) => ({ id: String(value), label: value, isOn: value === capacity }));
  return (
    <Card icon="people" title={t("mundo.armar.gente.titulo")} onClose={() => dispatch({ type: "closeCard" })}>
      <Chips legend={t("mundo.armar.gente.titulo")} isTitled kind="one" chips={chips} onPick={(id) => change(Number(id))} />
      <Stepper legend={t("mundo.armar.gente.otro")} value={capacity} range={CAPACITY_RANGE} onChange={change} />
      <HelpersTip plan={plan} />
      <p className="build-note">{t("mundo.armar.gente.nota")}</p>
    </Card>
  );
}
