"use client";
// Lo de arriba: el nombre, que ya viene sugerido, y la gente, el día y la ciudad. Cada cosa se toca y abre su ficha.
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { EVENT_TEXT_MAX } from "@/lib/plantillas.ts";
import { Icon, type IconName } from "@/world/icons.tsx";
import type { WorldPlan } from "@/world/types.ts";
import { DICE_ID, openerId, type BuildAction, type CardId } from "./state.ts";
import { focusOn } from "./useFocusCare.ts";
import { clock, dayOf, shortDay, timeOf } from "./when.ts";

/** Desde cuántas letras un nombre va más chico, para no tapar la isla. */
const LONG_NAME = 40;

interface EventHeadProps {
  plan: WorldPlan;
  card: CardId | null;
  /** Para volver de donde se vino: a elegir otro tipo de evento, o a la lista de eventos. */
  back: ReactNode;
  isNameAsked: boolean;
  dispatch(action: BuildAction): void;
}

export function EventHead({ plan, card, back, isNameAsked, dispatch }: EventHeadProps) {
  const t = useT();
  const lang = useLang();
  const { name, capacity, startsAtLocal, city, venue } = plan;
  const [rolls, setRolls] = useState(0);
  const roll = () => {
    setRolls(rolls + 1);
    dispatch({ type: "rollName" });
  };
  // Un nombre va en un renglón solo, aunque se vea en dos: Enter termina de escribirlo, guarda el teclado del celular y sigue
  // en lo que viene después.
  const finishOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.currentTarget.blur();
    focusOn(openerId("people"));
  };
  const basic = (id: CardId, icon: IconName, text: ReactNode, label?: string) => (
    <button
      type="button"
      id={openerId(id)}
      className="build-basic"
      aria-label={label}
      aria-expanded={card === id}
      onClick={() => dispatch({ type: "openCard", card: id })}
    >
      <Icon name={icon} />
      <span>{text}</span>
    </button>
  );
  return (
    <div className="build-head">
      <div className="build-title">
        {back}
        {/* El campo crece con lo escrito: la etiqueta repite el texto para darle el alto (build.css). */}
        <label className="build-name" data-text={name} data-long={name.length > LONG_NAME || undefined}>
          <span className="oculto-visual">{t("mundo.armar.nombre")}</span>
          <textarea
            rows={1}
            value={name}
            maxLength={EVENT_TEXT_MAX}
            spellCheck={false}
            enterKeyHint="done"
            data-asked={isNameAsked || undefined}
            onKeyDown={finishOnEnter}
            onChange={(event) => dispatch({ type: "write", change: { name: event.target.value.replaceAll("\n", " ") } })}
          />
        </label>
        <button type="button" id={DICE_ID} className="build-round" aria-label={t("mundo.armar.dado")} title={t("mundo.armar.dado")} onClick={roll}>
          {/* Con cada tiro se dibuja de nuevo, y rueda. */}
          <Icon name="dice" key={rolls} className={rolls > 0 ? "build-dice-rolled" : undefined} />
        </button>
      </div>
      <div className="build-basics">
        {basic("people", "people", <b>{capacity}</b>, t("mundo.armar.personas", { n: capacity }))}
        {basic(
          "when",
          "calendar",
          <>
            <b>{shortDay(lang, dayOf(startsAtLocal))}</b>
            <small>{clock(lang, timeOf(startsAtLocal))}</small>
          </>,
        )}
        {basic(
          "where",
          "pin",
          <>
            <b>{city || t("mundo.armar.sinCiudad")}</b>
            {venue && <small>{venue}</small>}
          </>,
        )}
      </div>
    </div>
  );
}
