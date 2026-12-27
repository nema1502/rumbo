"use client";
// La bandeja: todo lo que puede tener la isla, siempre a mano. Tocar lo que falta lo pone; tocar lo que está abre su ficha.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { placeText } from "@/world/place-text.ts";
import { placeIcon } from "@/world/places.ts";
import { PLACE_IDS, type OptionalPlaceId, type WorldPlan } from "@/world/types.ts";
import { openerId, type BuildAction, type CardId } from "./state.ts";

interface TrayProps {
  plan: WorldPlan;
  card: CardId | null;
  /** Lo que este servidor no puede cumplir no se ofrece. */
  without: readonly OptionalPlaceId[];
  dispatch(action: BuildAction): void;
}

export function Tray({ plan, card, without, dispatch }: TrayProps) {
  const t = useT();
  const offered = PLACE_IDS.filter((id) => id === "gate" || !without.includes(id));
  return (
    <ul className="build-tray" aria-label={t("mundo.armar.bandeja")}>
      {offered.map((id) => {
        const isPlaced = id === "gate" || plan.places.includes(id);
        const name = placeText(t, plan.template, id, "corto");
        return (
          <li key={id}>
            <button
              type="button"
              id={openerId(id)}
              className="build-piece"
              data-placed={isPlaced || undefined}
              aria-label={t(isPlaced ? "mundo.armar.puesto" : "mundo.cartel.poner", { lugar: name })}
              aria-expanded={isPlaced ? card === id : undefined}
              onClick={() => dispatch({ type: "tapPlace", id })}
            >
              <span className="build-piece-face">
                <Icon name={placeIcon(id, plan.look.theme)} />
                {/* Lo que falta lleva un más. Lo que está no lleva un tilde: parecería que tocarlo lo saca, y abre su ficha. */}
                {!isPlaced && (
                  <span className="build-piece-mark">
                    <Icon name="plus" />
                  </span>
                )}
              </span>
              <span aria-hidden="true">{name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
