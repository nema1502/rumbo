// La bolsa de papel: lo que se lleva la persona asoma por arriba, y adelante dice cuánto es. Es la misma en la caja, en el mostrador
// del stand que cobra y en la mano de quien compró.
import type { ReactNode } from "react";
import { Good } from "../goods/Good.tsx";
import { thingOf } from "../goods/things.ts";
import "./booth.css";

export interface Packed {
  id: string;
  /** Null es un monto suelto. */
  name: string | null;
  qty: number;
  paint: number;
}

interface BagProps {
  things: readonly Packed[];
  /** Lo que dice adelante. */
  children?: ReactNode;
  className?: string;
  /** En la caja, tocar lo que está adentro lo saca: qué lee el lector de pantalla y qué pasa. */
  take?: { label: (thing: Packed) => string; onTake: (id: string) => void };
}

/** Si solo se mira, asoman las primeras: con más, los números tapan los dibujos. */
const PEEK = 3;

export function Bag({ things, children, className = "", take }: BagProps) {
  return (
    <div className={`bag ${className}`} data-empty={things.length === 0 || undefined}>
      <i className="bag-handle" />
      <i className="bag-back" />
      <ul className="bag-things" {...(!take && { "aria-hidden": true })}>
        {(take ? things : things.slice(0, PEEK)).map((thing) => {
          const face = (
            <>
              <Good thing={thingOf(thing.name)} paint={thing.paint} />
              {thing.qty > 1 && <b key={thing.qty}>{thing.qty}</b>}
            </>
          );
          return (
            <li key={thing.id} data-thing={thing.id}>
              {take ? (
                <button type="button" aria-label={take.label(thing)} onClick={() => take.onTake(thing.id)}>
                  {face}
                </button>
              ) : (
                face
              )}
            </li>
          );
        })}
      </ul>
      <div className="bag-front">{children}</div>
    </div>
  );
}
