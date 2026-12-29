"use client";
// Los carteles de los lugares, pegados a la isla. Cada uno cubre su edificio: tocar la mesa es tocar su cartel. Van en
// HTML y no adentro del dibujo para que la letra mida lo mismo en un celular y en la pared, y para que se llegue a todos
// con el teclado.
import type { CSSProperties } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount, type T } from "@/i18n/format.ts";
import type { Lang } from "@/i18n/types.ts";
import type { TemplateId } from "@/lib/plantillas.ts";
import { Icon } from "./icons.tsx";
import { formatDollars } from "./money.ts";
import { placeText } from "./place-text.ts";
import { placeIcon } from "./places.ts";
import type { PlaceId, ThemeId } from "./types.ts";
import { usePinned, type Pin } from "./usePinned.ts";

/** Una caja del dibujo, en porcentajes (flat/view.ts). */
export interface SignBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Sign {
  id: PlaceId;
  box: SignBox;
  /** Cómo se llama ahora, si no es como siempre. */
  name?: string;
  /** Lo que ya pasó ahí. Si falta, el cartel dice solo el nombre. */
  count?: number;
  /** Todavía no está en la isla: tocarlo lo pone. */
  offered?: boolean;
}

interface PlaceSignsProps {
  signs: readonly Sign[];
  theme: ThemeId;
  template: TemplateId | null;
  selected: PlaceId | null;
  /** Con el motor el ratón va al lienzo: él dice en qué lugar está parado. */
  hovered?: PlaceId | null;
  /** Con el motor, cada cartel sigue a su lugar en vez de cubrir su caja en el dibujo. */
  pin?: Pin;
  /** Si falta, los carteles se leen y no se tocan: así van en la pared. */
  onPlace?(id: PlaceId): void;
  /** Lo mismo ya está en otros botones: con Tab no se pasa por acá, que sería recorrerlo dos veces. */
  isRepeated?: boolean;
}

const onStage = ({ left, top, width, height }: SignBox): CSSProperties => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });

/** El número del cartel, como se escribe. El de la fuente es plata. */
function countText(lang: Lang, { id, count }: Sign): string | null {
  if (count === undefined) return null;
  return id === "fountain" ? formatDollars(lang, count) : formatAmount(lang, count);
}

/** Lo que dice el cartel con todas las letras, para quien no lo ve: "Comida: 92" o "Poner: Poleras". */
function spokenSign(t: T, name: string, count: string | null, isOffered: boolean): string {
  if (isOffered) return t("mundo.cartel.poner", { lugar: name });
  return count === null ? name : t("mundo.cartel.cuenta", { lugar: name, n: count });
}

export function PlaceSigns({ signs, selected, hovered = null, ...shared }: PlaceSignsProps) {
  return (
    <ul className="world-signs">
      {signs.map((place) => (
        <PlaceSign key={place.id} place={place} selected={selected === place.id} hovered={hovered === place.id} {...shared} />
      ))}
    </ul>
  );
}

interface PlaceSignProps extends Pick<PlaceSignsProps, "theme" | "template" | "pin" | "onPlace" | "isRepeated"> {
  place: Sign;
  selected: boolean;
  hovered: boolean;
}

function PlaceSign({ place, theme, template, selected, hovered, pin, onPlace, isRepeated }: PlaceSignProps) {
  const t = useT();
  const lang = useLang();
  const { id, box, offered = false } = place;
  const element = usePinned<HTMLLIElement>(pin, id);
  const name = place.name ?? placeText(t, template, id, "corto");
  const count = countText(lang, place);
  const spoken = spokenSign(t, name, count, offered);
  const sign = (
    <span className="world-sign" aria-hidden="true">
      <Icon name={offered ? "plus" : placeIcon(id, theme)} />
      <span className="world-sign-name">{name}</span>
      {count !== null && <b>{count}</b>}
    </span>
  );
  return (
    <li ref={element} style={pin ? undefined : onStage(box)} data-place={id} data-counted={count !== null || undefined} data-hovered={hovered || undefined}>
      {onPlace ? (
        <button
          type="button"
          className="world-place"
          tabIndex={isRepeated ? -1 : undefined}
          aria-label={spoken}
          aria-pressed={offered ? undefined : selected}
          onClick={() => onPlace(id)}
        >
          {sign}
        </button>
      ) : (
        <span className="world-place">
          {sign}
          <span className="oculto-visual">{spoken}</span>
        </span>
      )}
    </li>
  );
}
