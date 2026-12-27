// La tapa de un evento: su isla, con los lugares que tiene y la gente que ya se inscribió, una figura por persona. Quienes
// entraron están adentro y quienes faltan, en el aro. Es un dibujo: no lleva JavaScript ni motor.
import type { ReactNode } from "react";
import type { T } from "@/i18n/index.ts";
import type { Lang } from "@/i18n/types.ts";
import { joinList } from "@/server/evento/fecha.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { placeKey } from "@/world/places.ts";
import type { OptionalPlaceId, WorldLook } from "@/world/types.ts";
import "./cover.css";

export interface EventIsland {
  look: WorldLook;
  places: readonly OptionalPlaceId[];
}

export interface EventCoverData extends EventIsland {
  registered: number;
  entered: number;
}

interface EventCoverProps {
  t: T;
  lang: Lang;
  /** Si no se pudo leer (server/evento/tapa.ts), queda solo lo que iba escrito encima. */
  cover: EventCoverData | undefined;
  children?: ReactNode;
}

export function EventCover({ t, lang, cover, children }: EventCoverProps) {
  if (!cover) return children;
  const { look, places, registered, entered } = cover;
  return (
    <div className="event-cover" data-world={look.theme}>
      <FlatMap cover look={look} places={places} inside={entered} waiting={Math.max(0, registered - entered)} label={describe(t, lang, places, registered)} />
      {children}
    </div>
  );
}

/** Lo mismo que se ve, para quien no lo ve: "La isla del evento: puerta, comida y café. Ya se inscribieron 23 personas." */
function describe(t: T, lang: Lang, places: readonly OptionalPlaceId[], registered: number): string {
  const names = (["gate", ...places] as const).map((id) => t(placeKey(id, "corto")).toLowerCase());
  const island = t("mundo.camino.tapa.isla", { lugares: joinList(lang, names) });
  if (registered === 0) return island;
  return `${island} ${registered === 1 ? t("mundo.camino.tapa.persona") : t("mundo.camino.tapa.personas", { n: registered })}`;
}
