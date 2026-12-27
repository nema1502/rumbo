// Lo que la isla deja elegido y recién se puede hacer con el evento publicado. Los stands se crean solos, una vez. La
// votación y el auspicio, no: el panel los muestra con todo puesto, y abrir la votación o depositar es un toque de alguien.
import type { Lang } from "../../i18n/index.ts";
import { SPONSOR_LIMIT } from "../../world/places.ts";
import type { BallotTopic } from "../../world/types.ts";
import { ensureStationCodes } from "../panel.ts";
import type { EventRecord } from "../repo.ts";
import { addNumberedStands } from "../stands.ts";
import { createBoothsOnce, readWorld } from "./tables.ts";

/** Crea los stands que pide la isla y les da su código. Se llama en cada paso de publicar: solo la primera vez hace algo. */
export async function openBooths(event: EventRecord, lang: Lang): Promise<void> {
  const created = await createBoothsOnce(event.id, (tx, count) => addNumberedStands(tx, event.id, count, lang));
  if (created) await ensureStationCodes(event);
}

/** Lo que el panel ya trae puesto. En null, lo que la isla no eligió: ahí el panel es el de siempre. */
export interface PanelProposal {
  topic: BallotTopic | null;
  sponsor: { perPerson: number; maxPeople: number } | null;
}

export async function panelProposal(event: EventRecord): Promise<PanelProposal> {
  const world = await readWorld(event);
  const perPerson = world?.perPerson ?? null;
  if (perPerson === null) return { topic: world?.topic ?? null, sponsor: null };
  // El auspicio alcanza para todo el cupo. Si después se agrandó el evento, para tanta gente como deje el tope.
  const covered = Math.floor(Math.round(SPONSOR_LIMIT * 100) / Math.round(perPerson * 100));
  return { topic: world?.topic ?? null, sponsor: { perPerson, maxPeople: Math.min(event.capacity ?? covered, covered) } };
}
