// Lo que trae una entrada, en dibujos: lo mismo que hay en la isla, con su nombre. Sin lista ni viñetas.
import { BUILDINGS } from "@/world/flat/Buildings.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import type { PlaceId, WorldLook } from "@/world/types.ts";
import "@/world/world.css";
import type { IncludedThing } from "./included.ts";
import "./entry.css";

interface PlaceDrawingProps {
  id: PlaceId;
  look: WorldLook;
  /** Lo que dice el lector de pantalla, si al lado no está escrito qué es. */
  label?: string;
}

/** Un lugar de la isla, solo: parado en su papel. */
export function PlaceDrawing({ id, look, label }: PlaceDrawingProps) {
  const Building = BUILDINGS[id];
  return (
    <svg className="flat place-drawing" data-world={look.theme} data-accent={look.accent} viewBox="-40 -50 80 58" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <Building c={paintFor(look, "auto")} emblem={look.emblem} open />
    </svg>
  );
}

export function Included({ things, look }: { things: readonly IncludedThing[]; look: WorldLook }) {
  return (
    <ul className="included">
      {things.map(({ id, name, place, times, detail }) => (
        <li key={id}>
          <PlaceDrawing id={place} look={look} />
          <strong data-dato>{name}</strong>
          {times > 1 && <b data-dato>{times}</b>}
          {detail && <span>{detail}</span>}
        </li>
      ))}
    </ul>
  );
}
