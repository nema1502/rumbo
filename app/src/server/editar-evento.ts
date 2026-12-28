import { createHash } from "node:crypto";
import { stationCodesExpireAt } from "../lib/station-code.ts";
import { checkEnd, DraftError, isoToLocal } from "./kit/borrador.ts";
import { checkEventBasics, localToIso, TemplateInputError } from "./kit/plantillas.ts";
import type { EventRecord, Repo } from "./repo.ts";

/** Lo que vio quien abrió el formulario, sin los datos del contrato ni los de la cuenta. */
export function eventEditForm(event: EventRecord) {
  const { name, description, startsAt, endsAt, timezone, place, venue, listOnly } = event;
  const version = createHash("sha256").update(JSON.stringify([name, description, startsAt, endsAt, timezone, place, venue, listOnly])).digest("hex");
  return {
    name, description, place, venue: venue ?? "", listOnly, version,
    startsAtLocal: Number.isFinite(Date.parse(startsAt)) ? isoToLocal(startsAt, timezone) : "",
    endsAtLocal: endsAt && Number.isFinite(Date.parse(endsAt)) ? isoToLocal(endsAt, timezone) : "",
  };
}

type Edit = Omit<ReturnType<typeof eventEditForm>, "listOnly"> & { listOnly?: boolean; confirmExpiry?: number };

/** Un texto guardado antes del tope no traba la edición: se deja o se acorta, pero no crece. */
const isTooLong = (text: string, saved: string, max: number) => text.length > Math.max(max, saved.length);

/** Con el turno del evento tomado: se valida todo antes del único UPDATE. */
export async function editEvent(repo: Repo, event: EventRecord, input: Edit) {
  const shown = eventEditForm(event);
  if (input.version !== shown.version) return { error: "changed" };
  if (isTooLong(input.venue.trim(), shown.venue, 80)) return { error: "venue" };
  if (isTooLong(input.description, shown.description, 2000)) return { error: "description" };
  try {
    const basics = checkEventBasics(input.name, input.place);
    // El campo muestra minutos: no redondear instantes ya guardados al editar solo el texto.
    const startsAt = input.startsAtLocal === shown.startsAtLocal ? event.startsAt : localToIso(input.startsAtLocal, event.timezone);
    if (!startsAt || !Number.isFinite(Date.parse(startsAt)) || isoToLocal(startsAt, event.timezone) !== input.startsAtLocal.trim()) return { error: "date" };
    let endsAt = event.endsAt;
    if (startsAt !== event.startsAt || input.endsAtLocal !== shown.endsAtLocal) {
      const unchangedEnd = input.endsAtLocal === shown.endsAtLocal ? event.endsAt : null;
      endsAt = input.endsAtLocal ? checkEnd({ ...event, startsAt }, input.endsAtLocal, unchangedEnd) : null;
    }
    const expiresAt = stationCodesExpireAt({ startsAt, endsAt });
    if (expiresAt !== stationCodesExpireAt(event) && input.confirmExpiry !== expiresAt) return { error: "expiry", expiresAt };
    const listOnly = input.listOnly === event.listOnly ? undefined : input.listOnly;
    if (listOnly !== undefined && !await repo.supportsListOnly()) return { error: "unavailable" };
    await repo.updateEvent(event.id, {
      name: basics.name,
      listOnly,
      description: input.description,
      startsAt,
      endsAt,
      place: basics.place,
      venue: input.venue.trim() || null,
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof TemplateInputError) return { error: error.field };
    if (error instanceof DraftError) return { error: error.code };
    throw error;
  }
}
