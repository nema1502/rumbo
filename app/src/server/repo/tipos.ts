// Los datos de un evento con la forma en que los usa la app: el evento, sus entradas y sus beneficios, las personas, los
// pases, lo que leyó el escáner, las cuentas y quien organiza. Son solo tipos: acá no corre nada.
import type { CredentialKind } from "../../lib/credential-kinds.ts";
import type { ScanVia } from "../../lib/escaner-api.ts";

export type PassStatus = "pending" | "active" | "checked_in";
export type BenefitKind = "lunch" | "merch" | "prize" | "other";
/** De dónde salió un beneficio de un pase: de su entrada, del sorteo, o dado a mano. */
export type GrantSource = "ticket" | "raffle" | "manual";

export interface EventRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** ISO 8601 */
  startsAt: string;
  endsAt: string | null;
  /** Zona horaria IANA del evento, para mostrar la hora como la lee la gente de ahí. */
  timezone: string;
  place: string;
  venue: string | null;
  organizerName: string;
  /** La cuenta de Stellar de quien organiza (clave pública), a donde van los pagos. */
  organizerAccount: string | null;
  /** El contrato rumbo-pass del evento, para los tipos de entrada que no tienen el suyo. */
  contractId: string | null;
  capacity: number | null;
  /** La plantilla de la que salió (src/server/kit/plantillas.ts), o null si se armó a mano. */
  template: string | null;
  /** Un borrador (false) se edita en el panel y no se ve en la página pública. */
  published: boolean;
  /** Si se inscribe por equipos (la hackatón). */
  teamSignup: boolean;
  /** Casilla del panel. Para decidir si se puede inscribir, usar isListOnly. */
  listOnly: boolean;
  /** La cuenta de organizador que lo creó (organizers.id), o null: los de muestra y los del servidor MCP no tienen dueño. */
  organizerId: string | null;
  createdAt: string;
}

export interface NewEvent {
  slug: string;
  name: string;
  description?: string;
  startsAt: string;
  endsAt?: string | null;
  timezone?: string;
  place: string;
  venue?: string | null;
  organizerName: string;
  organizerAccount?: string | null;
  contractId?: string | null;
  capacity?: number | null;
  template?: string | null;
  published?: boolean;
  teamSignup?: boolean;
  listOnly?: boolean;
  organizerId?: string | null;
  /** Solo para crear las muestras internas. */
  countsInMetrics?: boolean;
}

export type EventPatch = Partial<Omit<NewEvent, "slug" | "countsInMetrics">>;

export type SampleProof = { organizerAccount: string } | { guided: true } | { seedContract: string | null };

export interface TicketType {
  id: string;
  eventId: string;
  name: string;
  /** En USDC de prueba. 0 es inscripción gratis. */
  priceUsdc: number;
  /** El contrato rumbo-pass con ese precio. Si es null se usa el del evento. */
  contractId: string | null;
  sortOrder: number;
  /** Quién es la persona con esta entrada: asistente, jurado, mentora... */
  credentialKind: CredentialKind;
  /** El lugar que ocupa en la plantilla del evento, si salió de una. */
  templateSlot: string | null;
  /** Cómo salió el aviso a Pollar de su contrato (pollar-politica.ts). Null: sin contrato, o de antes de anotarlo. */
  pollarNotice: PollarNotice | null;
}

/** El aviso a Pollar de un contrato: aceptado, no aceptado (el panel lo reintenta) o sin a quién avisar. */
export type PollarNotice = "ok" | "failed" | "not_configured";

export interface NewTicketType {
  eventId: string;
  name: string;
  priceUsdc?: number;
  contractId?: string | null;
  sortOrder?: number;
  credentialKind?: CredentialKind;
  templateSlot?: string | null;
}

export interface TicketTypePatch {
  name?: string;
  priceUsdc?: number;
  contractId?: string | null;
  sortOrder?: number;
  credentialKind?: CredentialKind;
}

export interface Benefit {
  id: string;
  eventId: string;
  name: string;
  kind: BenefitKind;
  /** El puesto donde se canjea ("Mesa del almuerzo"). */
  station: string | null;
  sortOrder: number;
  /** La clave que tiene en la plantilla del evento, si salió de una. */
  templateKey: string | null;
  /** Cuántos hay en total (150 poleras), o null si no hay tope. */
  stock: number | null;
}

export interface NewBenefit {
  eventId: string;
  name: string;
  kind: BenefitKind;
  station?: string | null;
  sortOrder?: number;
  templateKey?: string | null;
  stock?: number | null;
}

export interface BenefitPatch {
  name?: string;
  station?: string | null;
  sortOrder?: number;
  stock?: number | null;
}

export interface Team {
  id: string;
  eventId: string;
  name: string;
  createdAt: string;
}

/** Una importación de lista: de dónde vino y el resumen (JSON) que va sumando la importación en tandas. */
export interface ImportRun {
  id: string;
  eventId: string;
  source: string;
  summary: Record<string, unknown>;
  createdAt: string;
}

/** Un beneficio que trae un tipo de entrada, con su número en el contrato de esa entrada. */
export interface TicketTypeBenefit extends Benefit {
  chainIndex: number;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface Pass {
  /** Ocho letras y números (base32): lo que va en el QR. */
  id: string;
  eventId: string;
  personId: string;
  ticketTypeId: string;
  /** La cuenta de Stellar de la persona (clave pública), o null si todavía no se creó. */
  account: string | null;
  status: PassStatus;
  /** Baja local: no altera lo emitido ni la asistencia en la cadena. */
  revokedAt?: string | null; // Ausente solo antes de la migración 026.
  /** La transacción de register o buy. */
  txHash: string | null;
  /** El número de pase que devolvió el contrato. */
  chainNumber: number | null;
  createdAt: string;
  activatedAt: string | null;
  checkedInAt: string | null;
  /** Si aceptó que la comunidad que organiza le escriba sobre sus próximos eventos (la casilla opcional del formulario). */
  contactConsent: boolean;
  contactConsentAt: string | null;
  /** La restricción de dieta que la persona dijo al inscribirse, o null. */
  diet: string | null;
  /** La importación de lista de la que salió, o null si se inscribió sola. */
  importRunId: string | null;
  /**
   * Enviándose o pendiente de conciliación. Vencida (ISSUE_EXPIRES_MS), otra lista la puede retomar. No se exponen ni la
   * ficha ni el destino.
   */
  issuing?: "sent" | "expired";
}

export interface IssueReservation {
  /** La ficha. Cambia cada vez que cambia la reserva: con una vieja ya no se puede mandar, ni soltar, ni activar. */
  id: string;
  /** Ya estaba tomada por otro intento, que no llegó a decir cómo terminó. */
  retry: boolean;
  /** Dónde y para quién se tomó: si aquel envío entró, la credencial es de esa cuenta. */
  contract: string;
  account: string;
  /** Lo que se mandó con ella, o null si no salió nada; y a qué hora. */
  txHash: string | null;
  sentAt: string;
}

export interface NewPass {
  eventId: string;
  personId: string;
  ticketTypeId: string;
  account?: string | null;
  status?: PassStatus;
  diet?: string | null;
  importRunId?: string | null;
}

export interface PassPatch {
  diet?: string | null;
  /**
   * Para retomar una inscripción que quedó pendiente con otra entrada. Solo se cambia en pases pendientes, y si
   * el pase vino de una importación solo lo cambia otra importación (la que viene con `importRunId`): la página
   * pública no convierte a una oradora importada en asistente.
   */
  ticketTypeId?: string;
  /** La importación que retoma un pase pendiente de una importación anterior que se cortó. */
  importRunId?: string | null;
  account?: string | null;
  status?: PassStatus;
  txHash?: string | null;
  chainNumber?: number | null;
  activatedAt?: string | null;
  checkedInAt?: string | null;
  /** La casilla de contacto: guarda también cuándo se aceptó (o lo borra si se desmarca). */
  contactConsent?: boolean;
}

/** Un beneficio de un pase: de dónde salió y con qué número se canjea en el contrato (null si no está en la cadena). */
export interface PassBenefit extends Benefit {
  source: GrantSource;
  grantedAt: string;
  chainIndex: number | null;
}

/** Un pase con todo lo que hace falta para dibujar la credencial o atender el escáner. */
export interface PassView {
  pass: Pass;
  person: Person;
  event: EventRecord;
  ticketType: TicketType;
  benefits: PassBenefit[];
  /** El contrato que le toca al pase: el de su entrada, o el del evento. */
  contractId: string | null;
}

/** Lo que el escáner registra. `synced` dice si ya llegó al contrato; `duplicate`, si el contrato lo rechazó por repetido. */
export interface CheckIn {
  id: string;
  clientId: string | null;
  eventId: string;
  passId: string;
  scannerId: string | null;
  /** La hora de la lectura, como la puso el escáner. */
  scannedAt: string;
  /** Cuándo llegó al servidor: la pone el servidor, y la constancia de asistencia muestra la menor de las dos. */
  receivedAt: string;
  /** Cómo se leyó la credencial, según lo comprobó el servidor. Null en lo que trajo el contraste con la cadena y en lo de antes. */
  via: ScanVia | null;
  synced: boolean;
  duplicate: boolean;
  /** La transacción que lo llevó al contrato. Sin `synced`, la que se mandó y todavía no se sabe cómo terminó. */
  txHash: string | null;
  /** Cuándo se mandó `txHash`. */
  txSentAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface NewCheckIn {
  /** El id de la cola local del escáner: con el mismo id no se registra dos veces. */
  clientId?: string | null;
  eventId: string;
  passId: string;
  scannerId?: string | null;
  scannedAt?: string;
  via?: ScanVia | null;
}

export interface Redemption extends CheckIn {
  benefitId: string;
}

export interface RecordedRedemption extends Redemption {
  /**
   * Cuántas personas llevan canjeado ese beneficio, con esta adentro. Se cuenta en el mismo turno en que se anota: dos
   * canjes a la vez leen números distintos, y el que pasa el tope es uno. No viene en lo que trae el contraste.
   */
  used?: number;
}

export interface NewRedemption extends NewCheckIn {
  benefitId: string;
}

/**
 * accepted también devuelve un reintento del mismo clientId, con su estado actual, sin crear otra fila. duplicate
 * trae la hora de lectura del canje no doble que ya tenía ese pase y ese beneficio ("ya canjeado a las...").
 */
export type RedemptionAdmission =
  | { status: "accepted"; redemption: Redemption }
  | { status: "duplicate"; at: string }
  | { status: "exhausted" | "invalid" | "revoked" };

export interface SyncMark {
  synced?: boolean;
  duplicate?: boolean;
  txHash?: string | null;
  txSentAt?: string | null;
  error?: string | null;
}

/** SOLO RED DE PRUEBA: la cuenta que el servidor guarda por una persona, con su llave secreta. */
export interface DevAccount {
  personId: string;
  publicKey: string;
  secretKey: string;
  funded: boolean;
  createdAt: string;
}

/** Quién custodia la cuenta propia de una persona. Hoy, solo Pollar (Google o correo). */
export type WalletProvider = "pollar";

/** La cuenta de Stellar que es de la persona: la llave la tiene ella (o quien la custodia), nunca el servidor. */
export interface WalletLink {
  personId: string;
  provider: WalletProvider;
  publicKey: string;
  linkedAt: string;
}

/** Un desafío SEP-53: el mensaje que la cuenta firma para probar que es de quien dice. Sirve una sola vez. */
export interface WalletChallenge {
  id: string;
  publicKey: string;
  message: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

/** Lo que el contrato le pide autorizar a una cuenta propia, mientras el navegador lo firma. Se usa una sola vez. */
export interface WalletAuthRequest {
  id: string;
  passId: string;
  publicKey: string;
  contractId: string;
  fn: "register" | "buy";
  /** La autorización sin firmar, en XDR (base64), tal como salió de la simulación. */
  entryXdr: string;
  validUntilLedger: number;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

/** Quien organiza, con su cuenta propia (Pollar). Sin correo: solo la clave pública, quién la custodia y el nombre que dio Pollar. */
export interface Organizer {
  id: string;
  publicKey: string;
  provider: WalletProvider;
  name: string;
  createdAt: string;
  lastLoginAt: string;
}

/** Una sesión de organizador. El id es la huella (SHA-256 en hex) de la ficha que viaja en la cookie, nunca la ficha. */
export interface OrganizerSession {
  id: string;
  organizerId: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

/** Lo que se anota de cada evento (024-registro-evento.sql). Ni nombres ni correos de quienes asisten. */
export type EventActionKind = "station_code" | "scanner_removed" | "import" | "stand_created" | "stand_changed" | "stand_deleted" | "panel_key" | "pool_opened" | "pool_closed" | "scanner_authorized" | "scanner_retired" | "scanner_discarded";

/** Cómo se entró al panel para hacerlo: con la cuenta de organizador, o con la clave del evento. */
export type EventActionVia = "organizer" | "key";

export interface NewEventAction {
  eventId: string;
  action: EventActionKind;
  via: EventActionVia;
  /** La cuenta de organizador, cuando se entró con ella. Con la clave, null. */
  organizerId: string | null;
}

export interface EventAction extends NewEventAction {
  id: string;
  /** La cuenta de organizador (o null con la clave, o si la cuenta ya no está). */
  organizerPublicKey: string | null;
  createdAt: string;
}

export interface EventStats {
  passes: number;
  active: number;
  checkedIn: number;
  byTicketType: Array<{ ticketTypeId: string; name: string; passes: number }>;
  byBenefit: Array<{ benefitId: string; name: string; granted: number; redeemed: number; duplicates: number }>;
  /** Check-ins y canjes que el escáner registró y todavía no llegaron al contrato. */
  pendingSync: number;
}
