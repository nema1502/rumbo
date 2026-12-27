"use client";
// Los carteles de los lugares, pegados a la isla. Cada uno cubre su edificio: tocar la mesa es tocar su cartel. Van en
// HTML y no adentro del dibujo para que la letra mida lo mismo en un celular y en la pared, y para que se llegue a todos
// con el teclado.
import type { CSSProperties } from "react";
import { useT } from "@/i18n/client.tsx";
import type { T } from "@/i18n/index.ts";
import { Icon } from "./icons.tsx";
import { placeKey } from "./places.ts";
import type { PlaceId } from "./types.ts";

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
  /** Si falta, los carteles se leen y no se tocan: así van en la pared. */
  onPlace?(id: PlaceId): void;
}

const onStage = ({ left, top, width, height }: SignBox): CSSProperties => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });

/** Lo que dice el cartel con todas las letras, para quien no lo ve: "Comida: 92" o "Poner: Poleras". */
function spokenSign(t: T, name: string, { count, offered }: Sign): string {
  if (offered) return t("mundo.cartel.poner", { lugar: name });
  return count === undefined ? name : t("mundo.cartel.cuenta", { lugar: name, n: count });
}

export function PlaceSigns({ signs, selected, onPlace }: PlaceSignsProps) {
  const t = useT();
  return (
    <ul className="world-signs">
      {signs.map((place) => {
        const { id, box, count, offered = false } = place;
        const name = t(placeKey(id, "corto"));
        const spoken = spokenSign(t, name, place);
        const sign = (
          <span className="world-sign" aria-hidden="true">
            <Icon name={offered ? "plus" : id} />
            <span className="world-sign-name">{name}</span>
            {count !== undefined && <b>{count}</b>}
          </span>
        );
        return (
          <li key={id} style={onStage(box)} data-counted={count !== undefined || undefined}>
            {onPlace ? (
              <button type="button" className="world-place" aria-label={spoken} aria-pressed={offered ? undefined : selected === id} onClick={() => onPlace(id)}>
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
      })}
    </ul>
  );
}
