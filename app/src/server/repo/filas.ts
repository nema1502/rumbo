// Cómo se lee cada fila de la base: de las columnas de la tabla al tipo que usa la app (tipos.ts). Acá se empareja lo que
// SQLite y Postgres dan distinto, y se cuida que una fila mal guardada no tumbe ninguna pantalla.
import { isCredentialKind } from "../../lib/credential-kinds.ts";
import type { ScanVia } from "../../lib/escaner-api.ts";
import { isReadableDate } from "../../lib/fecha-iso.ts";
import { readJson, type Row } from "../base/index.ts";
import type {
  Benefit,
  BenefitKind,
  CheckIn,
  EventAction,
  EventActionKind,
  EventRecord,
  ImportRun,
  IssueReservation,
  Organizer,
  OrganizerSession,
  Pass,
  PassStatus,
  Person,
  PollarNotice,
  Redemption,
  Team,
  TicketType,
  WalletLink,
  WalletProvider,
} from "./tipos.ts";

export const str = (v: unknown): string => String(v);
export const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
export const num = (v: unknown): number => Number(v);
export const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
/** SQLite guarda los booleanos como 1 y 0; Postgres los da como true y false. */
export const bool = (v: unknown): boolean => v === true || Number(v) === 1;

/**
 * Una fecha leída de la base, lista para mostrar. Si una fila quedó con una que no se puede leer (guardada antes
 * de que se validara, o un año que el driver de Postgres no sabe leer), vale la de respaldo: ninguna pantalla
 * revienta por una fila. scripts/sanear-fechas.mjs las lista y las borra.
 */
const readableOr = (value: unknown, fallback: unknown): string => (isReadableDate(value) ? value : str(fallback));

const VIAS: readonly ScanVia[] = ["live", "printed", "manual"];
const viaOf = (v: unknown): ScanVia | null => (VIAS.includes(v as ScanVia) ? (v as ScanVia) : null);

export function rowToEvent(row: Row): EventRecord {
  return {
    id: str(row.id),
    slug: str(row.slug),
    name: str(row.name),
    description: str(row.description ?? ""),
    startsAt: str(row.starts_at),
    endsAt: strOrNull(row.ends_at),
    timezone: str(row.timezone),
    place: str(row.place),
    venue: strOrNull(row.venue),
    organizerName: str(row.organizer_name),
    organizerAccount: strOrNull(row.organizer_account),
    contractId: strOrNull(row.contract_id),
    capacity: numOrNull(row.capacity),
    template: strOrNull(row.template),
    published: bool(row.published),
    teamSignup: bool(row.team_signup),
    listOnly: bool(row.list_only),
    organizerId: strOrNull(row.organizer_id),
    createdAt: str(row.created_at),
  };
}

export function rowToOrganizer(row: Row): Organizer {
  return {
    id: str(row.id),
    publicKey: str(row.public_key),
    provider: str(row.provider) as WalletProvider,
    name: str(row.name ?? ""),
    createdAt: str(row.created_at),
    lastLoginAt: str(row.last_login_at),
  };
}

export function rowToOrganizerSession(row: Row): OrganizerSession {
  return { id: str(row.id), organizerId: str(row.organizer_id), createdAt: str(row.created_at), expiresAt: str(row.expires_at), lastSeenAt: str(row.last_seen_at) };
}

const POLLAR_NOTICES: readonly string[] = ["ok", "failed", "not_configured"] satisfies PollarNotice[];

export function rowToTicketType(row: Row): TicketType {
  return {
    id: str(row.id),
    eventId: str(row.event_id),
    name: str(row.name),
    priceUsdc: num(row.price_usdc),
    contractId: strOrNull(row.contract_id),
    sortOrder: num(row.sort_order),
    credentialKind: isCredentialKind(row.credential_kind) ? row.credential_kind : "attendee",
    templateSlot: strOrNull(row.template_slot),
    pollarNotice: POLLAR_NOTICES.includes(String(row.pollar_notice)) ? (row.pollar_notice as PollarNotice) : null,
  };
}

export function rowToBenefit(row: Row): Benefit {
  return {
    id: str(row.id),
    eventId: str(row.event_id),
    name: str(row.name),
    kind: str(row.kind) as BenefitKind,
    station: strOrNull(row.station),
    sortOrder: num(row.sort_order),
    templateKey: strOrNull(row.template_key),
    stock: numOrNull(row.stock),
  };
}

export function rowToTeam(row: Row): Team {
  return { id: str(row.id), eventId: str(row.event_id), name: str(row.name), createdAt: str(row.created_at) };
}

export function rowToImportRun(row: Row): ImportRun {
  return {
    id: str(row.id),
    eventId: str(row.event_id),
    source: str(row.source),
    summary: readJson<Record<string, unknown>>(row.summary),
    createdAt: str(row.created_at),
  };
}

export function rowToEventAction(row: Row): EventAction {
  return {
    id: str(row.id),
    eventId: str(row.event_id),
    action: str(row.action) as EventActionKind,
    via: row.via === "organizer" ? "organizer" : "key",
    organizerId: strOrNull(row.organizer_id),
    organizerPublicKey: strOrNull(row.organizer_public_key),
    createdAt: str(row.created_at),
  };
}

export function rowToWalletLink(row: Row): WalletLink {
  return { personId: str(row.person_id), provider: "pollar", publicKey: str(row.public_key), linkedAt: str(row.linked_at) };
}

export function rowToPerson(row: Row): Person {
  const email = str(row.email);
  const erased = email.startsWith("erased:") && !email.includes("@");
  return { id: str(row.id), name: erased ? "" : str(row.name), email: erased ? "" : email, createdAt: str(row.created_at) };
}

/** Cuánto espera otra importación para retomar una credencial que se está emitiendo. */
export const ISSUE_EXPIRES_MS = 5 * 60_000;

/** Las reservas tomadas antes de esta hora están vencidas. */
export const issueCutoff = (): string => new Date(Date.now() - ISSUE_EXPIRES_MS).toISOString();

export function rowToPass(row: Row): Pass {
  return {
    id: str(row.id),
    eventId: str(row.event_id),
    personId: str(row.person_id),
    ticketTypeId: str(row.ticket_type_id),
    account: strOrNull(row.account),
    status: str(row.status) as PassStatus,
    txHash: strOrNull(row.tx_hash),
    chainNumber: numOrNull(row.chain_number),
    createdAt: str(row.created_at),
    activatedAt: strOrNull(row.activated_at),
    revokedAt: Object.hasOwn(row, "revoked_at") ? strOrNull(row.revoked_at) : undefined,
    // La hora de entrada la pone la lectura de la puerta: si no se puede leer, vale la de activación.
    checkedInAt: row.checked_in_at === null || row.checked_in_at === undefined ? null : readableOr(row.checked_in_at, row.activated_at ?? row.created_at),
    contactConsent: bool(row.contact_consent),
    contactConsentAt: strOrNull(row.contact_consent_at),
    diet: strOrNull(row.diet),
    importRunId: strOrNull(row.import_run_id),
    ...(row.issue_id ? { issuing: str(row.issue_reserved_at) < issueCutoff() ? ("expired" as const) : ("sent" as const) } : {}),
  };
}

/** La reserva de un pase que se está emitiendo. */
export function rowToReservation(row: Row): IssueReservation {
  const [contract, account] = JSON.parse(str(row.issue_target)) as [string, string];
  return { id: str(row.issue_id), retry: true, contract, account, txHash: strOrNull(row.tx_hash), sentAt: str(row.issue_reserved_at) };
}

export function rowToCheckIn(row: Row): CheckIn {
  return {
    id: str(row.id),
    clientId: strOrNull(row.client_id),
    eventId: str(row.event_id),
    passId: str(row.pass_id),
    scannerId: strOrNull(row.scanner_id),
    scannedAt: readableOr(row.scanned_at, row.created_at),
    receivedAt: readableOr(row.received_at, row.created_at),
    via: viaOf(row.via),
    synced: bool(row.synced),
    duplicate: bool(row.duplicate),
    txHash: strOrNull(row.tx_hash),
    txSentAt: strOrNull(row.tx_sent_at),
    error: strOrNull(row.error),
    createdAt: str(row.created_at),
  };
}

export function rowToRedemption(row: Row): Redemption {
  return { ...rowToCheckIn(row), benefitId: str(row.benefit_id) };
}
