// Lo mismo que se ve en la isla de un evento, para quien no la ve: "La isla del evento: puerta, comida y café. Ya se inscribieron 23
// personas."
import type { T } from "@/i18n/index.ts";
import type { Lang } from "@/i18n/types.ts";
import { joinList } from "@/server/evento/fecha.ts";
import { placeKey } from "@/world/places.ts";
import type { EventCoverData } from "./event-island.ts";

export function describeIsland(t: T, lang: Lang, { places, registered }: EventCoverData): string {
  const names = (["gate", ...places] as const).map((id) => t(placeKey(id, "corto")).toLowerCase());
  const island = t("mundo.camino.tapa.isla", { lugares: joinList(lang, names) });
  if (registered === 0) return island;
  return `${island} ${registered === 1 ? t("mundo.camino.tapa.persona") : t("mundo.camino.tapa.personas", { n: registered })}`;
}
