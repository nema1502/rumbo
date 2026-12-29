import { StrKey } from "@stellar/stellar-sdk";
import { badgePath } from "../../lib/insignia.ts";
import type { ProfileInput, PublicProfile } from "../../lib/perfil.ts";
import { getDb, marks } from "../base/index.ts";
import { myCredentials } from "../cuenta.ts";
import { listedEvents } from "../evento/por-lista.ts";
import { eventIslands } from "../evento/tapa.ts";
import { archivedReceipt } from "../evidencia.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { badgesReady, collectionAt, findBadge } from "../insignia/tabla.ts";
import { accountCharacter, charactersOf } from "../personaje.ts";
import { canAskPollar } from "../pollar-persona.ts";
import type { EventRecord, Organizer, Pass, Repo } from "../repo.ts";
import { retentionInstalled } from "../retencion/schema.ts";

/**
 * Delegar la resolución de identidad al álbum, incluida la cuenta sin billetera.
 * Proyectar solo las filas de pases: el álbum no necesita cargar titulares,
 * generar claves ni construir enlaces personales para esta consulta.
 * `isPartial`: Pollar no contestó, y pueden faltar los pases que solo se encuentran por el correo. Un servidor sin su clave
 * los encuentra siempre por la cuenta: ahí no falta ninguno.
 */
async function ownedPasses(repo: Repo, organizer: Organizer): Promise<{ passes: Pass[]; isPartial: boolean }> {
  const projection: Repo = Object.create(repo);
  let rows: Pass[] = [];
  projection.listPassesOf = async owner => {
    rows = await repo.listPassesOf(owner);
    return [];
  };
  const { person } = await myCredentials(projection, organizer);
  const passes = rows.filter(pass => !pass.revokedAt);
  const gone = await erasedOnRequest(passes);
  return { passes: passes.filter(({ id }) => !gone.has(id)), isPartial: person.kind === "unavailable" && canAskPollar() };
}

/** Los pases que alguien pidió borrar, ya borrados. Sin esto, su página seguiría diciendo su nombre al lado de ese evento. */
async function erasedOnRequest(passes: readonly Pass[]): Promise<ReadonlySet<string>> {
  const db = getDb();
  if (passes.length === 0 || !(await retentionInstalled(db))) return new Set();
  const rows = await db.all(`SELECT pass_id FROM retention_pass WHERE requested_at IS NOT NULL AND erased_at IS NOT NULL AND pass_id IN (${marks(passes)})`, passes.map(({ id }) => id));
  return new Set(rows.map((row) => String(row.pass_id)));
}

interface Attendance {
  id: string;
  event: EventRecord;
}

/** Los mismos que salen en /eventos. Uno que se llama como un correo, no: acá quedaría al lado del nombre de una persona. */
async function visibleEvents(repo: Repo): Promise<EventRecord[]> {
  if (!(await repo.supportsListOnly())) return [];
  return listedEvents(await repo.listEvents()).filter(event => !/\S@\S/.test(event.name));
}

interface Eligible {
  passes: Attendance[];
  events: EventRecord[];
  /** Pollar no contestó: puede faltar algún pase. Guardar ahora borraría el que falta. */
  isPartial?: true;
}

export async function eligible(repo: Repo, organizer: Organizer, includePasses = true): Promise<Eligible> {
  const visible = await visibleEvents(repo);
  if (!visible.length) return { passes: [], events: [] };
  const events = visible.filter(event => event.organizerId === organizer.id);
  if (!includePasses) return { passes: [], events };

  const byId = new Map(visible.map(event => [event.id, event]));
  const { passes, isPartial } = await ownedPasses(repo, organizer);
  const attended = new Map<string, Attendance>();
  for (const pass of passes) {
    const event = byId.get(pass.eventId);
    if (event && pass.status === "checked_in" && !attended.has(event.id)) attended.set(event.id, { id: pass.id, event });
  }
  return { passes: [...attended.values()], events, ...(isPartial && { isPartial }) };
}

/** El personaje que armó: el de su cuenta o, si nunca eligió uno ahí, el de la primera insignia que muestra. */
export async function chosenCharacter(organizer: Organizer, passes: readonly Attendance[]): Promise<{ character?: string }> {
  const own = await accountCharacter(organizer.id);
  if (own) return { character: own };
  const made = await charactersOf(passes.map(({ id }) => id));
  const first = passes.map(({ id }) => made.get(id)).find(Boolean);
  return first ? { character: first } : {};
}

/** Solo comprobantes ya guardados. Nunca pedir una insignia, firmar ni crear un enlace de certificado. */
async function proof(repo: Repo, { id, event }: Attendance) {
  const network = reportNetwork();
  if (network === "solana") return {};
  const badge = (await badgesReady()) ? await findBadge(id) : null;
  if (badge && StrKey.isValidContract(badge.contract) && Number.isInteger(badge.number) && badge.number > 0 && badge.number <= 0xffffffff) {
    const collection = await collectionAt(badge.contract);
    if (collection?.eventId === event.id) return { badgeHref: badgePath(badge.contract, badge.number) };
  }
  // Como en verificacion.ts: la primera entrada que llegó a la red y sigue en el explorador.
  const entry = (await repo.listCheckInsForPass(id))
    .filter(scan => !scan.duplicate && scan.synced && scan.txHash)
    .sort((a, b) => a.scannedAt.localeCompare(b.scannedAt))[0];
  const hash = entry?.txHash;
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash) || await archivedReceipt(event.id, hash)) return {};
  return { proofHref: explorerUrl(network, "tx", hash) };
}

/** Lo guardado solo expresa consentimiento. Titularidad, visibilidad y asistencia se vuelven a consultar. */
export async function project(repo: Repo, organizer: Organizer, input: ProfileInput): Promise<PublicProfile> {
  const { name, bio, community, passIds, eventIds } = input;
  if (!passIds.length && !eventIds.length) return { name, bio, community, ...(await chosenCharacter(organizer, [])), badges: [], events: [] };
  const current = await eligible(repo, organizer, passIds.length > 0);
  const passes = current.passes.filter(pass => passIds.includes(pass.id));
  const events = current.events.filter(event => eventIds.includes(event.id));
  const islands = await eventIslands([...new Set([...events, ...passes.map(pass => pass.event)])]);
  const islandOf = (event: EventRecord) => {
    const island = islands.get(event.id);
    return island ? { island: { look: island.look, places: island.places } } : {};
  };
  const profile: PublicProfile = {
    name, bio, community,
    ...(await chosenCharacter(organizer, passes)),
    badges: await Promise.all(passes.map(async pass => ({
      name: pass.event.name,
      ...islandOf(pass.event),
      ...(await proof(repo, pass)),
    }))),
    events: await Promise.all(events.map(async event => ({
      name: event.name,
      href: `/e/${encodeURIComponent(event.slug)}`,
      startsAt: event.startsAt,
      endsAt: event.endsAt ?? event.startsAt,
      timezone: event.timezone,
      // Como en el informe para auspiciar, cuentan las entradas, no las inscripciones ni las lecturas repetidas.
      entered: (await repo.listPasses(event.id)).filter(pass => pass.status === "checked_in").length,
      ...islandOf(event),
    }))),
  };

  // La identidad, las islas y los comprobantes pueden tardar. No entregar una foto
  // anterior a un cambio de visibilidad, aunque la selección siga publicada.
  if (!passes.length && !events.length) return profile;
  const latest = await visibleEvents(repo);
  const byId = new Map(latest.map(event => [event.id, event]));
  profile.badges = profile.badges.filter((_, i) => byId.has(passes[i].event.id));
  profile.events = profile.events.filter((_, i) => byId.get(events[i].id)?.organizerId === organizer.id);
  return profile;
}
