// Lo que manda el navegador al guardar una isla. No se le cree nada: cada cosa que se elige es de una lista cerrada o está
// entre sus límites, y el logo se mira por adentro. Acá se frena lo que no puede salir de la pantalla; el nombre, la fecha y
// el cupo los revisa quien guarda el evento (checkTemplateInput), que sabe decir cuál está mal.
import { z } from "zod";
import { EVENT_TEXT_MAX, TEMPLATE_IDS } from "../../lib/plantillas.ts";
import { DEFAULT_TIME_ZONE, isTimeZone } from "../../lib/zona.ts";
import { BALLOT_TOPICS, BOOTHS_RANGE, CREW_IDS, DINNER_IDS, MEAL_IDS, SHIRTS_FOR, SPONSOR_LIMIT } from "../../world/places.ts";
import { withCapacity } from "../../world/plan.ts";
import type { SaveError } from "../../world/saving.ts";
import { ACCENT_IDS, EMBLEM_IDS, PLACE_IDS, THEME_IDS, type WorldPlan } from "../../world/types.ts";
import { STOCK_MAX } from "../kit/borrador.ts";
import { decodeLogo } from "./logo.ts";
import type { LogoChange } from "./tables.ts";

/** Un texto escrito a mano. El largo justo de cada uno se mira después: acá se frena el que no tiene sentido. */
const text = z.string().max(500);
/** Algunas fichas de una lista, sin repetir. */
const someOf = <V extends string>(values: readonly V[]) => z.array(z.enum(values)).refine((chosen) => new Set(chosen).size === chosen.length);
/** Cuántos hay de algo. Los detalles aceptan más que los botones de la isla, y al guardarla tienen que seguir estando. */
const stock = z.number().int().min(1).max(STOCK_MAX);

const planSchema: z.ZodType<WorldPlan> = z.object({
  template: z.enum(TEMPLATE_IDS),
  name: text,
  startsAtLocal: text,
  // La dice el navegador, y puede traer una que acá no se conoce: con esa hora el evento se arma igual, y se ve en su ficha.
  timezone: z.string().max(64).refine(isTimeZone).catch(DEFAULT_TIME_ZONE),
  city: text,
  venue: text,
  organizer: text,
  // Un casillero vacío no es un número: se explica como un cupo que falta.
  capacity: z.number().catch(0),
  places: someOf(PLACE_IDS.filter((id) => id !== "gate")),
  options: z.object({
    food: z.object({ meals: someOf(MEAL_IDS), dinner: z.enum(DINNER_IDS) }),
    coffee: z.object({ cap: stock.nullable() }),
    shirts: z.object({ for: z.enum(SHIRTS_FOR), count: stock }),
    booths: z.object({ count: z.number().int().min(BOOTHS_RANGE.min).max(BOOTHS_RANGE.max) }),
    raffle: z.object({ prizes: stock }),
    stage: z.object({ roles: someOf(CREW_IDS) }),
    vote: z.object({ topic: z.enum(BALLOT_TOPICS) }),
    fountain: z.object({ perPerson: z.number().positive().max(SPONSOR_LIMIT) }),
  }),
  look: z.object({ theme: z.enum(THEME_IDS), accent: z.enum(ACCENT_IDS), emblem: z.enum(EMBLEM_IDS), logoUrl: z.string().nullable() }),
});

export type ParsedPlan = { ok: true; plan: WorldPlan; logo: LogoChange } | { ok: false; error: Extract<SaveError, "general" | "venue" | "logo"> };

/** `currentLogo` es la dirección del logo que el evento ya tiene: si vuelve igual, queda. Cualquier otra dirección no sirve. */
export function parsePlan(raw: unknown, currentLogo: string | null = null): ParsedPlan {
  const read = planSchema.safeParse(raw);
  if (!read.success) return { ok: false, error: "general" };
  const plan = read.data;
  if (plan.venue.trim().length > EVENT_TEXT_MAX) return { ok: false, error: "venue" };
  const { logoUrl } = plan.look;
  const logo = logoUrl === null ? "remove" : logoUrl === currentLogo ? "keep" : decodeLogo(logoUrl);
  if (!logo) return { ok: false, error: "logo" };
  // Vuelve a pasar por el cupo: el auspicio queda en uno de los montos que se ofrecen con esa cantidad de gente.
  return { ok: true, plan: withCapacity(plan, plan.capacity), logo };
}
