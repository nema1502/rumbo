"use client";
// Cuánta gente entra. Cada figura del aro es un lugar: al mover la barra se las ve llegar o irse. Y cuántas personas van a hacer
// falta ese día para atender, que es lo que más se olvida.
import { useT } from "@/i18n/client.tsx";
import type { WorldPlan } from "@/world/types.ts";
import { helpersNeeded, type Helpers } from "../estimates.ts";
import { Slider, Stepper } from "../fields.tsx";
import { CAPACITY_RANGE, CAPACITY_STOPS, nearestStop, type BuildAction } from "../state.ts";
import { Card, Tip } from "./Card.tsx";

function whyKey({ door, tables }: Helpers): string {
  if (tables > 0) return "mundo.armar.gente.porque";
  return door === 1 ? "mundo.armar.gente.porqueUna" : "mundo.armar.gente.porquePuerta";
}

export function PeopleCard({ plan, dispatch }: { plan: WorldPlan; dispatch(action: BuildAction): void }) {
  const t = useT();
  const { capacity } = plan;
  const helpers = helpersNeeded(plan);
  const legend = t("mundo.armar.gente.cuantas");
  const change = (value: number) => dispatch({ type: "setCapacity", capacity: value });
  return (
    <Card
      icon="people"
      title={t("mundo.armar.gente.titulo")}
      help={t(whyKey(helpers), { puerta: helpers.door })}
      onClose={() => dispatch({ type: "closeCard" })}
    >
      <Stepper legend={legend} value={capacity} range={CAPACITY_RANGE} onChange={change} />
      <Slider legend={legend} stops={CAPACITY_STOPS} at={nearestStop(capacity)} onChange={change} />
      <Tip icon="heart">{t("mundo.armar.gente.ayudan", { total: helpers.door + helpers.tables })}</Tip>
    </Card>
  );
}
