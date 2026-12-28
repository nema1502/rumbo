// El aro de la brújula con el mar y sin isla. Es el lugar vacío del álbum, con la costa punteada de la que iría ahí, y lo que
// se ve cuando un enlace no lleva a ningún evento. En el medio va lo que se le ponga.
import type { ReactNode } from "react";
import { Ring } from "@/world/flat/Compass.tsx";
import { Traveller } from "@/world/flat/Nature.tsx";
import { Surroundings } from "@/world/flat/Surroundings.tsx";
import { coastline } from "@/world/flat/coast.ts";
import { paintFor, type FlatLight } from "@/world/flat/palette.ts";
import { TILT, VIEW, smoothPath } from "@/world/flat/view.ts";
import type { OptionalPlaceId, WorldLook } from "@/world/types.ts";
import "@/world/world.css";

/** Los colores de Rumbo, para lo que no es de ningún evento. */
export const RUMBO_LOOK: WorldLook = { theme: "island", accent: "orange", emblem: "compass", logoUrl: null };
/** Lo que mide y cómo es la costa punteada: la de una isla con unos cuantos lugares. */
const SOMEDAY: readonly OptionalPlaceId[] = ["stage", "food", "coffee", "raffle", "shirts"];
const COAST = smoothPath(coastline(SOMEDAY, 0, 72));

interface EmptySeaProps {
  light?: FlatLight;
  mini?: boolean;
  /** La costa punteada de la isla que falta. */
  outline?: boolean;
  /** Parado en el centro, que es el 0, 0. */
  children?: ReactNode;
}

export function EmptySea({ light = "auto", mini = false, outline = false, children }: EmptySeaProps) {
  const c = paintFor(RUMBO_LOOK, light);
  return (
    <svg className="flat empty-sea" data-world={RUMBO_LOOK.theme} data-accent={RUMBO_LOOK.accent} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`} aria-hidden="true">
      <Surroundings theme={RUMBO_LOOK.theme} c={c} mini={mini} />
      <Ring c={c} side="back" mini={mini} />
      {outline && (
        <>
          <path d={COAST} fill={c("shallow")} opacity=".22" />
          <path d={COAST} fill="none" stroke={c("foam")} strokeWidth={mini ? 5 : 3.2} strokeDasharray={mini ? "1 13" : "1 9.5"} strokeLinecap="round" />
        </>
      )}
      {!mini && (
        <g transform="translate(-146 34)">
          <Traveller theme={RUMBO_LOOK.theme} c={c} />
        </g>
      )}
      {children}
      <Ring c={c} side="front" mini={mini} />
    </svg>
  );
}

/** La aguja de la marca acostada sobre el agua. Quien la pone le dice cómo gira. */
export function SeaNeedle({ light = "auto", className }: { light?: FlatLight; className: string }) {
  const c = paintFor(RUMBO_LOOK, light);
  return (
    <g transform={`scale(1 ${TILT})`}>
      <g className={className}>
        <path d="M0-118 28 0 0-13-28 0Z" fill={c("point")} />
        <path d="M0 118-28 0 0 13 28 0Z" fill={c("cream")} />
        <circle r="13" fill={c("deep")} stroke={c("cream")} strokeWidth="8" />
      </g>
    </g>
  );
}
