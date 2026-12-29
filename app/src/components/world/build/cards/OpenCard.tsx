"use client";
// La ficha que está abierta. Cada una es una pregunta con sus respuestas para tocar.
import type { BuildSettings } from "../BuildStage.tsx";
import type { SaveNext } from "@/world/saving.ts";
import type { BuildAction, BuildState } from "../state.ts";
import { LookCard } from "./LookCard.tsx";
import { MoreCard } from "./MoreCard.tsx";
import { PeopleCard } from "./PeopleCard.tsx";
import { PlaceCard } from "./PlaceCard.tsx";
import { WhenCard } from "./WhenCard.tsx";
import { WhereCard } from "./WhereCard.tsx";

interface OpenCardProps {
  state: BuildState;
  settings: BuildSettings;
  dispatch(action: BuildAction): void;
  onSave(next: SaveNext): void;
}

export function OpenCard({ state, settings, dispatch, onSave }: OpenCardProps) {
  const { plan, card, notice, logo } = state;
  const asked = notice?.kind === "missing" ? notice.field : null;
  switch (card) {
    case null:
      return null;
    case "people":
      return <PeopleCard plan={plan} dispatch={dispatch} />;
    case "when":
      return <WhenCard plan={plan} today={settings.today} lastsMs={settings.lastsMs} dispatch={dispatch} />;
    case "where":
      return <WhereCard plan={plan} cities={settings.cities} isAsked={asked === "city"} dispatch={dispatch} />;
    case "look":
      return <LookCard plan={plan} logo={logo} dispatch={dispatch} />;
    case "more":
      return <MoreCard onSave={onSave} onClose={() => dispatch({ type: "closeCard" })} />;
    default:
      // Una por lugar: al pasar de uno a otro se abre de nuevo, con su foco.
      return (
        <PlaceCard
          key={card}
          id={card}
          plan={plan}
          isFixed={settings.fixed.some((id) => id === card)}
          isAsked={asked === "organizer"}
          dispatch={dispatch}
        />
      );
  }
}
