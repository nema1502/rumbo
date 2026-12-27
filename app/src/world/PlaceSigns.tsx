"use client";
// Los carteles de los lugares, pegados a la isla. Cada uno cubre su edificio: tocar la mesa es tocar su cartel. Van en
// HTML y no adentro del dibujo para que la letra mida lo mismo en un celular y en la pared, y para que se llegue a todos
// con el teclado.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "./icons.tsx";
import { placeKey } from "./places.ts";
import type { PlaceId } from "./types.ts";
import { usePinned, type Pin } from "./usePinned.ts";

/** Una caja del escenario, en porcentajes: sale del dibujo (flat/view.ts) o de la cámara del motor. */
export interface SignBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Sign {
  id: PlaceId;
  box: SignBox;
  /** Lo que ya pasó ahí. Si falta, el cartel dice solo el nombre. */
  count?: number;
  /** Todavía no está en la isla: tocarlo lo pone. */
  offered?: boolean;
}

interface PlaceSignsProps {
  signs: readonly Sign[];
  selected: PlaceId | null;
  /** Con el motor el ratón va al lienzo: él dice en qué lugar está parado. */
  hovered?: PlaceId | null;
  /** Con el motor, cada cartel sigue a su lugar en vez de cubrir su caja en el dibujo. */
  pin?: Pin;
  /** Si falta, los carteles se leen y no se tocan: así van en la pared. */
  onPlace?(id: PlaceId): void;
}

export function PlaceSigns({ signs, selected, hovered = null, pin, onPlace }: PlaceSignsProps) {
  return (
    <ul className="world-signs">
      {signs.map((sign) => (
        <PlaceSign key={sign.id} sign={sign} selected={selected === sign.id} hovered={hovered === sign.id} pin={pin} onPlace={onPlace} />
      ))}
    </ul>
  );
}

interface PlaceSignProps extends Pick<PlaceSignsProps, "pin" | "onPlace"> {
  sign: Sign;
  selected: boolean;
  hovered: boolean;
}

function PlaceSign({ sign: { id, box, count, offered = false }, selected, hovered, pin, onPlace }: PlaceSignProps) {
  const t = useT();
  const element = usePinned<HTMLLIElement>(pin, id);
  const name = t(placeKey(id, "corto"));
  const spoken = offered ? t("mundo.cartel.poner", { lugar: name }) : count === undefined ? name : t("mundo.cartel.cuenta", { lugar: name, n: count });
  const sign = (
    <span className="world-sign" aria-hidden="true">
      <Icon name={offered ? "plus" : id} />
      <span className="world-sign-name">{name}</span>
      {count !== undefined && <b>{count}</b>}
    </span>
  );
  const place = { left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` };
  return (
    <li ref={element} style={pin ? undefined : place} data-counted={count !== undefined || undefined} data-hovered={hovered || undefined}>
      {onPlace ? (
        <button type="button" className="world-place" aria-label={spoken} aria-pressed={offered ? undefined : selected} onClick={() => onPlace(id)}>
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
