"use client";
// La ficha de un lugar: qué hace, lo que se elige ahí y cómo sacarlo. Lo que se puede elegir sale del catálogo
// (src/world/places.ts): sumar una opción allá la suma acá.
import { Campo } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { EVENT_TEXT_MAX } from "@/lib/plantillas.ts";
import { PLACES, amountsFor, placeKey, type Choice } from "@/world/places.ts";
import type { PlaceId, WorldPlan } from "@/world/types.ts";
import { formatDollars, sponsorForecast } from "../estimates.ts";
import { Chips, Stepper, type ChipItem } from "../fields.tsx";
import { placeText } from "../place-text.ts";
import type { BuildAction } from "../state.ts";
import { Card, Tip } from "./Card.tsx";
import { HelpersTip } from "./HelpersTip.tsx";

interface PlaceCardProps {
  id: PlaceId;
  plan: WorldPlan;
  /** Un lugar que ya no se puede sacar. */
  isFixed: boolean;
  /** Si se abrió porque falta decir quién organiza. */
  isAsked: boolean;
  dispatch(action: BuildAction): void;
}

export function PlaceCard({ id, plan, isFixed, isAsked, dispatch }: PlaceCardProps) {
  const t = useT();
  const { template, options } = plan;
  const remove = id !== "gate" && !isFixed && (
    <button type="button" className="build-link" onClick={() => dispatch({ type: "removePlace", id })}>
      {t("mundo.armar.sacar")}
    </button>
  );
  return (
    <Card icon={id} title={placeText(t, template, id, "nombre")} onClose={() => dispatch({ type: "closeCard" })} aside={remove}>
      <p>{placeText(t, template, id, "frase")}</p>
      {PLACES[id].choices
        .filter((choice) => choice.when?.(options) ?? true)
        .map((choice) => (
          <ChoiceField key={choice.field} id={id} choice={choice} plan={plan} dispatch={dispatch} />
        ))}
      {id === "gate" && <Organizer value={plan.organizer} isAsked={isAsked} dispatch={dispatch} />}
      {id === "gate" && <HelpersTip plan={plan} />}
      {id === "fountain" && <SponsorExample plan={plan} />}
      {PLACES[id].note && <p className="build-note">{t(isFixed ? "mundo.armar.quedaPuesta" : placeKey(id, "nota"))}</p>}
    </Card>
  );
}

interface ChoiceFieldProps {
  id: PlaceId;
  choice: Choice;
  plan: WorldPlan;
  dispatch(action: BuildAction): void;
}

/** Una pregunta del lugar, con la forma que le toca: pastillas, un número o un monto. */
function ChoiceField({ id, choice, plan, dispatch }: ChoiceFieldProps) {
  const t = useT();
  const lang = useLang();
  const { options, capacity } = plan;
  const legend = t(placeKey(id, choice.field));
  if (choice.kind === "count") {
    const write = (value: number) => dispatch({ type: "setOptions", place: id, options: choice.write(options, value) });
    return <Stepper legend={legend} value={choice.read(options)} range={choice} onChange={write} />;
  }
  if (choice.kind === "amount") {
    const chosen = choice.read(options);
    const chips = amountsFor(capacity).map((amount): ChipItem => ({ id: String(amount), label: formatDollars(lang, amount), isOn: amount === chosen }));
    const pick = (amount: string) => dispatch({ type: "setOptions", place: id, options: choice.write(options, Number(amount)) });
    return <Chips legend={legend} kind="one" chips={chips} onPick={pick} />;
  }
  const chips = choice.chips.map((chip): ChipItem => ({ id: chip.id, label: t(placeKey(id, choice.field, chip.id)), isOn: chip.isOn(options) }));
  const pick = (picked: string) => {
    const chip = choice.chips.find((each) => each.id === picked);
    if (chip) dispatch({ type: "setOptions", place: id, options: chip.tap(options) });
  };
  return <Chips legend={legend} kind={choice.kind} chips={chips} onPick={pick} />;
}

/** Quién organiza, en la ficha de la puerta: es lo que se lee al llegar. */
function Organizer({ value, isAsked, dispatch }: { value: string; isAsked: boolean; dispatch(action: BuildAction): void }) {
  const t = useT();
  return (
    <Campo
      id="build-organizer"
      etiqueta={t("mundo.armar.organiza")}
      ayuda={t("mundo.armar.organizaAyuda")}
      value={value}
      maxLength={EVENT_TEXT_MAX}
      autoComplete="organization"
      onChange={(event) => dispatch({ type: "write", change: { organizer: event.target.value } })}
      data-asked={isAsked || undefined}
    />
  );
}

/** Lo que costaría, dicho antes de poner un peso. */
function SponsorExample({ plan }: { plan: WorldPlan }) {
  const t = useT();
  const lang = useLang();
  const { come, pays, returns } = sponsorForecast(plan);
  return <Tip icon="coin">{t("mundo.armar.ejemplo", { vienen: come, paga: formatDollars(lang, pays), vuelven: formatDollars(lang, returns) })}</Tip>;
}
