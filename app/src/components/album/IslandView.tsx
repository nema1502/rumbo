// La isla de un evento con el cielo de una hora, o dormida: con la puerta cerrada y sin una luz, si esa persona todavía no
// llegó. Es la figurita del álbum y, en grande, su tapa. Es un adorno: qué evento es y cuándo se dice al lado.
import type { EventIsland } from "@/components/world/cover/event-island.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { defaultLook } from "@/world/templates.ts";
import { HourSky } from "./HourSky.tsx";
import { hasLamps } from "./hour.ts";
import "./album.css";

/** Si la isla no se pudo leer sale una sin lugares: la figurita no falta. */
export const BARE_ISLAND: EventIsland = { look: defaultLook(null), places: [] };
/** La hora a la que duerme la que todavía espera: con la luna a un costado, donde no la tapa el aro. */
export const ASLEEP_AT = 21.5;

interface IslandViewProps {
  island: EventIsland | undefined;
  /** De 0 a 24. Null si todavía duerme. */
  hour: number | null;
  /** Para verla chica, en la grilla. */
  mini?: boolean;
  /** La gente, en grande: quienes entraron y quienes faltan. */
  inside?: number;
  waiting?: number;
}

export function IslandView({ island = BARE_ISLAND, hour, mini = false, inside, waiting }: IslandViewProps) {
  const isAsleep = hour === null;
  const skyHour = hour ?? ASLEEP_AT;
  const awakeLight = hasLamps(skyHour) ? "night" : "day";
  return (
    <span className={mini ? "island-view island-small" : "island-view"} data-asleep={isAsleep || undefined}>
      <HourSky look={island.look} hour={skyHour} />
      <FlatMap mini={mini} look={island.look} places={island.places} inside={inside} waiting={waiting} open={!isAsleep} light={isAsleep ? "auto" : awakeLight} />
    </span>
  );
}
