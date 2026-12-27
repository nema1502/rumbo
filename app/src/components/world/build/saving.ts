// Lo que la pantalla de armar le pide a quien guarda, y lo que espera de vuelta. Un evento nuevo y un borrador se guardan con
// acciones distintas (NewEvent.tsx y EditEvent.tsx): la pantalla no sabe cuál es.
import type { T } from "../../../i18n/index.ts";
import type { QuotaReached } from "../../../server/kit/crear-evento.ts";
import { SAVE_ERRORS, type SaveError, type SaveNext } from "../../../world/saving.ts";
import type { WorldPlan } from "../../../world/types.ts";
import type { MissingField } from "./state.ts";

/** Por qué no se pudo. `text` es lo que lee la persona. */
export interface SaveProblem {
  error: SaveError;
  text: string;
}

/** Guarda la isla. Si algo no se pudo devuelve por qué; si salió bien, null, y muchas veces ya se está yendo a otra página. */
export type SaveIsland = (plan: WorldPlan, next: SaveNext, key?: string) => Promise<SaveProblem | null>;

/** Lo que se completa tocando la isla no se explica en una ventana: se abre su ficha, con el foco en ese campo. */
export const ASKED_BY: Partial<Record<SaveError, MissingField>> = { name: "name", place: "city", organizer: "organizer", date: "date" };

function reachedText(t: T, quota: QuotaReached): string {
  if (quota.reason === "global") return t("panel.cuenta.topeGlobal");
  if (quota.reason === "ip") return t("panel.cuenta.topeIp");
  return quota.limit === 1 ? t("panel.cuenta.topeUno") : t("panel.cuenta.tope", { n: quota.limit });
}

/** El tope alcanzado, en palabras: cuál es y en cuánto se libera. */
export function quotaText(t: T, quota: QuotaReached): string {
  const hours = Math.ceil(quota.freesInMs / 3600_000);
  const frees = hours <= 1 ? t("panel.cuenta.liberaUna") : t("panel.cuenta.libera", { horas: hours });
  return `${reachedText(t, quota)} ${frees}`;
}

/** Si un texto de la dirección es uno de los problemas que se saben explicar. */
export const isSaveError = (value: unknown): value is SaveError => typeof value === "string" && Object.hasOwn(SAVE_ERRORS, value);

/** Lo que contestó la acción del servidor, listo para mostrar. */
export function problemOf(t: T, { error, quota }: { error: SaveError; quota?: QuotaReached }): SaveProblem {
  return { error, text: quota ? quotaText(t, quota) : t(SAVE_ERRORS[error]) };
}
