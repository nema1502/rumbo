// Una parada del camino: el mismo edificio que está en la isla, parado sobre el sendero, con su nombre. Es un botón que
// cuenta qué hay ahí. Tocarlo no lo pinta: eso pasa cuando la mesa lee el QR.
import type { CSSProperties } from "react";
import { BUILDINGS } from "../../../world/flat/Buildings.tsx";
import type { Paint } from "../../../world/flat/palette.ts";
import { Icon } from "../../../world/icons.tsx";
import type { EmblemId } from "../../../world/types.ts";
import type { Stop } from "./stops.ts";

interface PathStopProps {
  c: Paint;
  emblem: EmblemId;
  stop: Stop;
  /** Dónde va en el tablero, en porcentajes. */
  at: CSSProperties;
  isNext: boolean;
  isSelected: boolean;
  /** Se acaba de pintar, con la credencial abierta. */
  isFresh: boolean;
  /** El auspicio pagó por esta visita: la puerta lleva su moneda. */
  hasCoin: boolean;
  name: string;
  /** Cómo está, con palabras: a la vista lo dicen el color y el tilde. */
  status: string;
  onSelect(): void;
}

export function PathStop({ c, emblem, stop, at, isNext, isSelected, isFresh, hasCoin, name, status, onSelect }: PathStopProps) {
  const Building = BUILDINGS[stop.id];
  const { state, used, total } = stop;
  return (
    <li className="path-place" style={at} data-state={state} data-next={isNext || undefined} data-fresh={isFresh || undefined}>
      <button type="button" className="path-stop" aria-pressed={isSelected} onClick={onSelect}>
        {/* El 0, 0 es el piso, y entra el más alto: el faro */}
        <svg className="path-building" viewBox="-34 -68 68 78" aria-hidden="true">
          <ellipse className="path-spot" rx="30" ry="9.5" />
          <g className="path-paint">
            <Building c={c} emblem={emblem} open />
          </g>
        </svg>
        <span className="path-name">{name}</span>
        <span className="oculto-visual">, {status}</span>
        {(state === "done" || state === "started") && (
          <span className="path-badge" aria-hidden="true">
            {state === "done" ? <Icon name="check" /> : `${used}/${total}`}
          </span>
        )}
        {hasCoin && <span className="path-coin" aria-hidden="true" />}
      </button>
    </li>
  );
}
