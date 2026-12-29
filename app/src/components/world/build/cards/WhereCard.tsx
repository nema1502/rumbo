"use client";
// La ciudad, con un toque o escrita: Rumbo sirve en cualquiera. El lugar puede esperar, y muchas veces espera.
import { useState } from "react";
import { Campo } from "@/components/Campo.tsx";
import { useT } from "@/i18n/client.tsx";
import { EVENT_TEXT_MAX } from "@/lib/plantillas.ts";
import type { WorldPlan } from "@/world/types.ts";
import { Chips } from "../fields.tsx";
import type { BuildAction } from "../state.ts";
import { Card } from "./Card.tsx";

interface WhereCardProps {
  plan: WorldPlan;
  cities: readonly string[];
  /** Si se abrió porque falta la ciudad. */
  isAsked: boolean;
  dispatch(action: BuildAction): void;
}

export function WhereCard({ plan, cities, isAsked, dispatch }: WhereCardProps) {
  const t = useT();
  const { city, venue } = plan;
  // Lo escrito va aparte: si no, al escribir "La Paz" se prendería su pastilla y el renglón quedaría en blanco.
  const [written, setWritten] = useState(cities.includes(city) ? "" : city);
  const pick = (id: string) => {
    setWritten("");
    dispatch({ type: "setCity", city: id });
  };
  const write = (value: string) => {
    setWritten(value);
    dispatch({ type: "setCity", city: value });
  };
  const chips = cities.map((id) => ({ id, label: <span data-dato>{id}</span>, isOn: id === city && written === "" }));
  return (
    <Card icon="pin" title={t("mundo.armar.donde.titulo")} onClose={() => dispatch({ type: "closeCard" })}>
      <Chips legend={t("mundo.armar.donde.ciudad")} kind="one" chips={chips} onPick={pick} />
      <div className="build-pair">
        <Campo
          id="build-city"
          etiqueta={t("mundo.armar.donde.otra")}
          value={written}
          maxLength={EVENT_TEXT_MAX}
          autoComplete="address-level2"
          onChange={(event) => write(event.target.value)}
          data-asked={isAsked || undefined}
        />
        <Campo
          id="build-venue"
          etiqueta={t("mundo.armar.donde.lugar")}
          value={venue}
          maxLength={EVENT_TEXT_MAX}
          autoComplete="off"
          onChange={(event) => dispatch({ type: "write", change: { venue: event.target.value } })}
        />
      </div>
    </Card>
  );
}
