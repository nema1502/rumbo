import { StrKey } from "@stellar/stellar-sdk";
import { badgePath } from "../../lib/insignia.ts";
import type { ProfileInput, PublicProfile } from "../../lib/perfil.ts";
import { myCredentials } from "../cuenta.ts";
import { isListOnly, listOnlyConfigValid } from "../evento/por-lista.ts";
import { eventIslands } from "../evento/tapa.ts";
import { archivedReceipt } from "../evidencia.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { badgesReady, collectionAt, findBadge } from "../insignia/tabla.ts";
import type { EventRecord, Organizer, Pass, Repo } from "../repo.ts";

/**
 * Delegar la resolución de identidad al álbum, incluida la cuenta sin billetera.
 * Proyectar solo las filas de pases: el álbum no necesita cargar titulares,
 * generar claves ni construir enlaces personales para esta consulta.
 */
async function ownedPasses(repo: Repo, organizer: Organizer): Promise<Pass[]> {
  const projection: Repo = Object.create(repo);
  let rows: Pass[] = [];
  projection.listPassesOf = async owner => {
    rows = await repo.listPassesOf(owner);
    return [];
  };
  await myCredentials(projection, organizer);
  return rows.filter(pass => !pass.revokedAt);
}

interface Attendance {
  id: string;
  event: EventRecord;
}

/** La configuración puede nombrar incluso un borrador ajeno. Validarla antes de reducir la lista. */
async function visibleEvents(repo: Repo): Promise<EventRecord[]> {
  if (!(await repo.supportsListOnly())) return [];
  const all = await repo.listEvents();
  if (!listOnlyConfigValid(all)) return [];
  return all.filter(event => event.published && !isListOnly(event) && !event.name.includes("@"));
}

export async function eligible(repo: Repo, organizer: Organizer, includePasses = true): Promise<{ passes: Attendance[]; events: EventRecord[] }> {
  const visible = await visibleEvents(repo);
  if (!visible.length) return { passes: [], events: [] };
  const events = visible.filter(event => event.organizerId === organizer.id);
  if (!includePasses) return { passes: [], events };

  const byId = new Map(visible.map(event => [event.id, event]));
  const passes = await ownedPasses(repo, organizer);
  const attended = new Map<string, Attendance>();
  for (const pass of passes) {
    const event = byId.get(pass.eventId);
    if (event && pass.status === "checked_in" && !attended.has(event.id)) attended.set(event.id, { id: pass.id, event });
  }
  return { passes: [...attended.values()], events };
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
  if (!passIds.length && !eventIds.length) return { name, bio, community, badges: [], events: [] };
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
