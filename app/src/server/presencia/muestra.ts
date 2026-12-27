// Lo que solo existe en el evento de muestra, el único con auto_authorize en event_gates: los códigos de sus puestos, que son
// públicos, y por dónde va cada credencial en la guía (src/lib/guia-muestra.ts). En cualquier otro evento contesta null con
// la misma consulta que ya se hacía.
import type { T } from "../../i18n/index.ts";
import type { GuideState, SampleStation } from "../../lib/guia-muestra.ts";
import { formatStationCode, stationCodesExpired } from "../../lib/station-code.ts";
import { reportPath, reportToken } from "../informe/compartido.ts";
import { listStationCodes } from "../panel.ts";
import { getRepo, type Benefit, type EventRecord, type PassView } from "../repo.ts";
import { fromStroops } from "../stellar.ts";
import { eventBallots } from "../voto/votacion.ts";
import { countedPlace, getEventGate, getEventPool, isOpen, presenceCounts, sampleEventIds, type OpenPool } from "./tablas.ts";

/** Pasado esto desde que entró, si no contó es que se leyó sin las dos firmas. */
const COUNTING_MS = 2 * 60_000;

/** Los puestos con su código, en el orden del evento: la puerta y sus mesas. Se llama solo con el evento de muestra. */
export async function sampleStations(eventId: string, benefits: readonly Benefit[]): Promise<SampleStation[]> {
  const codes = await listStationCodes(eventId);
  const door = codes.find((c) => c.kind === "gate");
  return [
    ...(door ? [{ code: door.code, benefitId: null, name: "" }] : []),
    ...benefits.flatMap((b) => {
      const table = codes.find((c) => c.benefitId === b.id);
      return table ? [{ code: table.code, benefitId: b.id, name: b.name }] : [];
    }),
  ];
}

export interface SampleEvent {
  stations: SampleStation[];
  /** La página del auspicio y su pozo, o null si todavía no abrió. */
  sponsor: { path: string; pool: OpenPool } | null;
}

/** Null en cualquier evento que no sea el de muestra: el código de un puesto no se le muestra a nadie. */
export async function sampleEvent(event: EventRecord): Promise<SampleEvent | null> {
  const gate = await getEventGate(event.id);
  if (!gate?.autoAuthorize || stationCodesExpired(event)) return null;
  const [pool, stations] = await Promise.all([getEventPool(event.id), getRepo().listBenefits(event.id).then((b) => sampleStations(event.id, b))]);
  return { stations, sponsor: gate.poolContract && isOpen(pool) ? { path: `/pozo/${gate.poolContract}/${pool.poolId}`, pool } : null };
}

/** El evento que crea pnpm seed. También es para probar, pero sin la guía: donde hay uno guiado, sobra. */
const SEED_SLUG = "hackaton-comunidad";

/** El evento de muestra para quien mira en este idioma: el que lleva el nombre que le pone scripts/evento-auspicio.mjs. Si no está, otro. */
function sampleFor(t: T, samples: readonly EventRecord[]): EventRecord | undefined {
  const open = samples.filter((event) => event.published && !stationCodesExpired(event));
  return open.find(({ name }) => name === t("muestra.evento.titulo")) ?? open[0];
}

/** Los mismos eventos, con uno solo de los de muestra: el del idioma de quien mira. Los otros siguen abriendo con su enlace. */
export async function withOneSample(t: T, events: readonly EventRecord[]): Promise<EventRecord[]> {
  const ids = new Set(await sampleEventIds());
  const sample = sampleFor(t, events.filter(({ id }) => ids.has(id)));
  return events.filter((event) => event === sample || !(ids.has(event.id) || (sample && event.slug === SEED_SLUG)));
}

/** La página del evento de muestra, para invitar a probarlo. Sin ninguno abierto, la lista de eventos. */
export async function samplePath(t: T): Promise<string> {
  const events = await Promise.all((await sampleEventIds()).map((id) => getRepo().getEventById(id)));
  const sample = sampleFor(t, events.filter((event) => event !== null));
  return sample ? `/e/${sample.slug}` : "/eventos";
}

/** La puerta y la página del auspicio, con el auspicio ya abierto: lo que anuncia quien publica el evento de muestra. */
export async function sampleDoor(event: EventRecord): Promise<{ code: string; path: string } | null> {
  const sample = await sampleEvent(event);
  const door = sample?.stations.find((s) => s.benefitId === null);
  return sample?.sponsor && door ? { code: formatStationCode(door.code), path: sample.sponsor.path } : null;
}

/** Por dónde va esta credencial en la guía. Null si el evento no es el de muestra. */
export async function sampleGuide({ event, pass }: Pick<PassView, "event" | "pass">): Promise<GuideState | null> {
  const sample = await sampleEvent(event);
  if (!sample) return null;
  const [place, counts, ballots, token] = await Promise.all([countedPlace(event.id, pass.id), presenceCounts(event.id), eventBallots(event.id), reportToken(event.id)]);
  const { path, pool } = sample.sponsor ?? {};
  const late = pass.checkedInAt !== null && Date.now() - Date.parse(pass.checkedInAt) > COUNTING_MS;
  return {
    stations: sample.stations,
    sponsor: path && pool ? { path, perPerson: fromStroops(pool.perPerson), place, closed: place !== null ? null : counts.counted >= pool.maxPeople ? "full" : late ? "missed" : null } : null,
    ballot: ballots.find((b) => b.status === "open")?.id ?? null,
    report: token && reportPath(token),
  };
}
