// La página pública con los números de cada evento (site/numeros.html): suma los informes de varios eventos
// (buildEventReportData, o el JSON de `scripts/informe.mjs --json`) y deja solo lo que la cadena muestra. Entran
// únicamente los eventos cuya comunidad dijo que sí, con `optIn: true` en la lista; sin eso, el evento no está.
// Lo que quien organiza carga a mano (gasto en comida, minutos de Stellar, el sorteo) y lo de quien auspicia
// (su nombre, sus contactos, los stands y la ruta) van en el informe, nunca en la página. Lo usa
// scripts/pagina-publica.mjs.
import { explorerUrl, type ReportNetwork } from "../explorador.ts";
import type { EventReportData } from "../informe.ts";
import { validateUniqueEventSlugs } from "./consentimiento.ts";

export const PUBLIC_PAGE_VERSION = 1;
/** Cuántas transacciones acompañan cada número en la página. */
export const PUBLIC_TX_SAMPLE = 3;

/** La respuesta de la comunidad de un evento, como la anota quien publica la página. */
export interface PublicEventOptIn {
  slug: string;
  /** Solo `true` publica el evento: cualquier otra cosa, o no estar en la lista, lo deja afuera. */
  optIn?: unknown;
  /** Una foto del día: una ruta dentro del sitio (assets/...) o un enlace https. */
  photo?: string | null;
  /** O el video del día, con la misma regla. Si están los dos, va el video con la foto de cartel. */
  video?: string | null;
  /** El texto alternativo de la foto o el video, en los dos idiomas. */
  alt?: { es?: string; en?: string } | null;
}

export interface PublicTx {
  hash: string;
  url: string;
}

/** Un número de la página con algunas de sus transacciones. */
export interface PublicCount {
  count: number;
  txs: PublicTx[];
}

export interface PublicEvent {
  slug: string;
  name: string;
  community: string;
  startsAt: string;
  timezone: string;
  place: string;
  network: ReportNetwork;
  /** Credenciales emitidas. */
  issued: PublicCount;
  /** Entradas marcadas en la puerta. */
  checkedIn: PublicCount;
  /** Canjes de todos los beneficios del evento. */
  redeemed: PublicCount;
  contracts: Array<{ id: string; url: string }>;
  media: { kind: "photo" | "video"; src: string; poster: string | null; alt: { es: string; en: string } } | null;
}

export interface PublicPageData {
  version: typeof PUBLIC_PAGE_VERSION;
  generatedAt: string;
  totals: { events: number; issued: number; checkedIn: number; redeemed: number };
  /** Del más nuevo al más viejo. */
  events: PublicEvent[];
}

/** Si la comunidad dijo que sí: `optIn` tiene que ser exactamente `true`. */
export function isPublicOptIn(entry: unknown): entry is PublicEventOptIn & { optIn: true } {
  return Boolean(entry) && typeof entry === "object" && (entry as PublicEventOptIn).optIn === true && typeof (entry as PublicEventOptIn).slug === "string";
}

/** Una ruta dentro del sitio (sin salir de la carpeta) o un enlace https. Cualquier otra cosa no se publica. */
function mediaSrc(value: string | null | undefined, what: "foto" | "video", slug: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  const v = String(value).trim();
  const local = /^[A-Za-z0-9_][A-Za-z0-9_\-./]*$/.test(v) && !v.split("/").includes("..");
  let https = false;
  try {
    https = new URL(v).protocol === "https:";
  } catch {
    /* no es un enlace */
  }
  if (!local && !https) throw new Error(`La ${what} de ${slug} tiene que ser una ruta del sitio (assets/...) o un enlace https: "${v.slice(0, 80)}"`);
  return v;
}

function sample(network: ReportNetwork, txs: Array<{ hash: string }> | undefined): PublicTx[] {
  return (txs ?? []).slice(0, PUBLIC_TX_SAMPLE).map((t) => ({ hash: t.hash, url: explorerUrl(network, "tx", t.hash) }));
}

function publicEvent(data: EventReportData, optIn: PublicEventOptIn): PublicEvent {
  const slug = data.event.slug;
  if (data.example) throw new Error(`El informe de ${slug} es un ejemplo con datos ficticios: no va en la página pública.`);
  const network = data.network;
  const photo = mediaSrc(optIn.photo, "foto", slug);
  const video = mediaSrc(optIn.video, "video", slug);
  const alt = { es: optIn.alt?.es?.trim() || data.event.name, en: optIn.alt?.en?.trim() || data.event.name };
  return {
    slug,
    name: data.event.name,
    community: data.event.community,
    startsAt: data.event.startsAt,
    timezone: data.event.timezone,
    place: data.event.place,
    network,
    issued: { count: data.issued, txs: sample(network, data.issueTxs?.sample) },
    checkedIn: { count: data.checkedIn, txs: sample(network, data.checkInTxs?.sample) },
    redeemed: { count: data.benefits.reduce((acc, b) => acc + b.redeemed, 0), txs: sample(network, data.redemptionTxs?.sample) },
    contracts: data.contracts.map((c) => ({ id: c.id, url: explorerUrl(network, "contract", c.id) })),
    media: video ? { kind: "video", src: video, poster: photo, alt } : photo ? { kind: "photo", src: photo, poster: null, alt } : null,
  };
}

/**
 * Los datos de la página: los eventos de `reports` que tienen `optIn: true` en `optIns`, cada uno con sus números y
 * algunas transacciones, y la suma de todos. El resto de los informes no deja rastro.
 */
export function buildPublicPageData(reports: EventReportData[], optIns: PublicEventOptIn[], { generatedAt = new Date().toISOString() } = {}): PublicPageData {
  validateUniqueEventSlugs(optIns);
  const accepted = new Map<string, PublicEventOptIn>();
  for (const entry of optIns) if (isPublicOptIn(entry)) accepted.set(entry.slug, entry);

  const seen = new Set<string>();
  const events: PublicEvent[] = [];
  for (const data of reports) {
    const optIn = accepted.get(data.event.slug);
    if (!optIn) continue;
    if (seen.has(data.event.slug)) throw new Error(`El evento ${data.event.slug} llegó dos veces.`);
    seen.add(data.event.slug);
    events.push(publicEvent(data, optIn));
  }
  events.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  return {
    version: PUBLIC_PAGE_VERSION,
    generatedAt,
    totals: {
      events: events.length,
      issued: events.reduce((acc, e) => acc + e.issued.count, 0),
      checkedIn: events.reduce((acc, e) => acc + e.checkedIn.count, 0),
      redeemed: events.reduce((acc, e) => acc + e.redeemed.count, 0),
    },
    events,
  };
}
