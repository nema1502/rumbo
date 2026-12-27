// El mundo de una votación cuando no se pudo leer el del evento: una isla que tiene solo su puerta. Se vota y se comprueba igual.
import type { EventCoverData } from "@/components/world/cover/event-island.ts";
import { defaultLook } from "@/world/templates.ts";

export const PLAIN_ISLAND: EventCoverData = { look: defaultLook(null), places: [], registered: 0, entered: 0 };
