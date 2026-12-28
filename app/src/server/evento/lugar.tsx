// Dónde pasa todo lo de un evento: su isla con la gente de ahora, la misma dormida, para esperar de noche, y la luz de la hora en su
// ciudad. Lo piden su página, la inscripción y la de equipos, y por eso las tres se ven como el mismo lugar.
import type { ReactNode } from "react";
import { partOf } from "@/components/scene/hour.ts";
import type { SceneTone } from "@/components/scene/Scene.tsx";
import { describeIsland } from "@/components/world/cover/describe.ts";
import { waitingOf } from "@/components/world/cover/event-island.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { getTemplate } from "@/lib/plantillas.ts";
import type { EventRecord } from "@/server/repo.ts";
import { hourIn } from "@/world/clock.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { defaultLook } from "@/world/templates.ts";
import type { WorldLook } from "@/world/types.ts";
import { eventCover } from "./tapa.ts";

export interface EventPlace {
  tone: SceneTone;
  look: WorldLook;
  isle: ReactNode;
  asleep: ReactNode;
}

export async function eventPlace(event: EventRecord): Promise<EventPlace> {
  const [lang, t, cover] = await Promise.all([getLang(), getT(), eventCover(event)]);
  // Si la isla no se pudo leer, sale la de su plantilla, con la puerta sola y sin gente.
  const look = cover?.look ?? defaultLook(getTemplate(event.template)?.id ?? null);
  const places = cover?.places ?? [];
  return {
    tone: partOf(hourIn(Date.now(), event.timezone)),
    look,
    isle: <FlatMap look={look} places={places} inside={cover?.entered} waiting={cover && waitingOf(cover)} label={cover && describeIsland(t, lang, cover)} />,
    asleep: <FlatMap look={look} places={places} waiting={cover?.registered} open={false} />,
  };
}
