"use client";
// La ficha que está abierta. Cada una es una pregunta con sus respuestas para tocar.
import type { BuildSettings } from "../BuildStage.tsx";
import type { SaveNext } from "@/world/saving.ts";
import type { BuildAction, BuildState } from "../state.ts";
import { lazy, Suspense } from "react";
import { useT } from "@/i18n/client.tsx";
import { Card } from "./Card.tsx";
import { PeopleCard } from "./PeopleCard.tsx";
import { PlaceCard } from "./PlaceCard.tsx";
import { WhenCard } from "./WhenCard.tsx";
import { WhereCard } from "./WhereCard.tsx";

const LookCard = lazy(() => import("./LookCard.tsx").then(({ LookCard }) => ({ default: LookCard })));
const MoreCard = lazy(() => import("./MoreCard.tsx").then(({ MoreCard }) => ({ default: MoreCard })));

interface OpenCardProps {
  state: BuildState;
  settings: BuildSettings;
  dispatch(action: BuildAction): void;
  onSave(next: SaveNext): void;
}

export function OpenCard({ state, settings, dispatch, onSave }: OpenCardProps) {
  const t = useT();
  const { plan, card, notice, logo } = state;
  const close = () => dispatch({ type: "closeCard" });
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
    case "more": {
      const waiting = (
        <Card icon={card === "look" ? "palette" : "list"} title={t(card === "look" ? "mundo.armar.tuIsla" : "mundo.armar.opciones")} onClose={close}>
          <p role="status">{t("mundo.armar.unMomento")}</p>
        </Card>
      );
      return (
        <Suspense key={card} fallback={waiting}>
          {card === "look" ? <LookCard plan={plan} logo={logo} dispatch={dispatch} /> : <MoreCard onSave={onSave} onClose={close} />}
        </Suspense>
      );
    }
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
