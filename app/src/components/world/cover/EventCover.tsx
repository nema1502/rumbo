// La tapa de un evento: su isla, con los lugares que tiene y la gente que ya se inscribió, una figura por persona. Quienes
// entraron están adentro y quienes faltan, en el aro. Es un dibujo: no lleva JavaScript ni motor.
import type { ReactNode } from "react";
import type { T } from "@/i18n/index.ts";
import type { Lang } from "@/i18n/types.ts";
import { joinList } from "@/server/evento/fecha.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { placeKey } from "@/world/places.ts";
import "./cover.css";
import { waitingOf, type EventCoverData } from "./event-island.ts";

interface EventCoverProps {
  t: T;
  lang: Lang;
  /** Si no se pudo leer, queda solo lo que iba escrito encima. */
  cover: EventCoverData | undefined;
  /** Lo que va escrito encima, como que la inscripción es gratis. */
  children?: ReactNode;
}

export function EventCover({ t, lang, cover, children }: EventCoverProps) {
  if (!cover) return children;
  const { look, places, entered } = cover;
  return (
    <div className="event-cover">
      <FlatMap cover look={look} places={places} inside={entered} waiting={waitingOf(cover)} label={describe(t, lang, cover)} />
      {children}
    </div>
  );
}

/** Lo mismo que se ve, para quien no lo ve: "La isla del evento: puerta, comida y café. Ya se inscribieron 23 personas." */
function describe(t: T, lang: Lang, { places, registered }: EventCoverData): string {
  const names = (["gate", ...places] as const).map((id) => t(placeKey(id, "corto")).toLowerCase());
  const island = t("mundo.camino.tapa.isla", { lugares: joinList(lang, names) });
  if (registered === 0) return island;
  return `${island} ${registered === 1 ? t("mundo.camino.tapa.persona") : t("mundo.camino.tapa.personas", { n: registered })}`;
}
