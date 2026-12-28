// In English: the data. One interface, Repo, and one implementation, with the same SQL for SQLite and Postgres. Names and
// emails live here and never go on the chain.
//
// Los datos del evento. Repo es la interfaz; SqlRepo la implementación, sobre la capa de src/server/base, con
// las mismas sentencias para los dos motores: SQLite en el desarrollo y las pruebas, Postgres (Supabase) en
// producción. Nombres y correos viven acá, nunca en la cadena.
import { randomUUID } from "node:crypto";
import { muestra } from "../i18n/muestra.ts";
import { CREDENTIAL_KINDS, isPublicKind, isCredentialKind, type CredentialKind } from "../lib/credential-kinds.ts";
import type { ScanVia } from "../lib/escaner-api.ts";
import { isReadableDate, isRealIsoDate } from "../lib/fecha-iso.ts";
import { getDb, jsonParam, readJson, type Db, type Row, type SqlValue } from "./base/index.ts";
import { plainSecrets } from "./base/cifrado.ts";
import { openSqlite } from "./base/sqlite.ts";
import { newPassId } from "./qr.ts";

// ---------- Los datos ----------

export type PassStatus = "pending" | "active" | "checked_in";
export type BenefitKind = "lunch" | "merch" | "prize" | "other";
/** De dónde salió un beneficio de un pase: de su entrada, del sorteo, o dado a mano. */
export type GrantSource = "ticket" | "raffle" | "manual";

// Los tipos de credencial (quién es la persona en el evento) viven en src/lib/credential-kinds.ts.
export { CREDENTIAL_KINDS, isCredentialKind, type CredentialKind };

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

type SampleProof = { organizerAccount: string } | { guided: true } | { seedContract: string | null };

export const GUIDED_CAPACITY = 500;
export const GUIDED_SAMPLE = {
  es: {
    name: muestra.es["muestra.evento.titulo"],
    description: "Un evento de muestra, para probar Rumbo de los dos lados: quien llega y quien atiende.",
    organizer: "La comunidad",
  },
  en: {
    name: muestra.en["muestra.evento.titulo"],
    description: "A sample event, to try both sides of Rumbo: the people who arrive and the people at the door.",
    organizer: "The community",
  },
} as const;

/** La identidad que usa seed tanto al crear la muestra como al reconocer una instalación anterior. */
export const SEED_SLUG = "hackaton-comunidad";
export const SEED_SAMPLE = {
  es: {
    name: "Hackatón de la comunidad",
    description: "Un día entero para construir en equipo. Inscribite gratis, o sumá el almuerzo.",
    organizer: "La comunidad",
    free: "Inscripción",
    paid: "Con almuerzo",
  },
  en: {
    name: "Community hackathon",
    description: "A whole day to build as a team. Register for free, or add lunch.",
    organizer: "The community",
    free: "Registration",
    paid: "Full day",
  },
} as const;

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
const POLLAR_NOTICES: readonly string[] = ["ok", "failed", "not_configured"] satisfies PollarNotice[];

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

/** Cuánto espera otra importación para retomar una credencial que se está emitiendo. */
export const ISSUE_EXPIRES_MS = 5 * 60_000;

/** Las reservas tomadas antes de esta hora están vencidas. */
const issueCutoff = (): string => new Date(Date.now() - ISSUE_EXPIRES_MS).toISOString();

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

export class RevokedPass extends Error {}

/** Dentro de la transacción de lectura: la baja y el alta de la fila se ordenan por el mismo pase.
 * En SQLite BEGIN IMMEDIATE ya tomó el turno. El turno termina antes de hablar con la red. */
export async function lockPassForScan(tx: Db, passId: string, eventId?: string): Promise<"allowed" | "invalid" | "revoked"> {
  const pass = await tx.one(
    // La fila completa distingue el esquema 025 sin consultar el catálogo por cada lectura.
    `SELECT * FROM passes WHERE id = ?${tx.dialect === "postgres" ? " FOR UPDATE" : ""}`,
    [passId],
  );
  if (!pass || (eventId !== undefined && pass.event_id !== eventId)) return "invalid";
  return !Object.hasOwn(pass, "revoked_at") || pass.revoked_at === null ? "allowed" : "revoked";
}

/**
 * accepted también devuelve un reintento del mismo clientId, con su estado actual, sin crear otra fila. duplicate
 * trae la hora de lectura del canje no doble que ya tenía ese pase y ese beneficio ("ya canjeado a las...").
 */
export type RedemptionAdmission =
  | { status: "accepted"; redemption: Redemption }
  | { status: "duplicate"; at: string }
  | { status: "exhausted" | "invalid" | "revoked" };

/**
 * El clientId ya está en un registro de otro pase, de otro evento o de otro beneficio. Con el mismo
 * clientId se reintenta lo mismo, nunca otra cosa: quien lo manda no recibe el registro ajeno.
 */
export class ClientIdTaken extends Error {
  readonly clientId: string;
  constructor(clientId: string) {
    super(`El clientId ${clientId} ya es de otro registro`);
    this.name = "ClientIdTaken";
    this.clientId = clientId;
  }
}

/**
 * La hora de una lectura no es una fecha que exista, o es de antes del año 2000: no entra al espejo. La forma la
 * mira primero el escáner (parseScanItems); esto es la última puerta, para cualquier otro camino que escriba.
 */
export class InvalidScannedAt extends Error {
  constructor(value: string) {
    super(`La hora de la lectura no es una fecha que exista: ${value.slice(0, 40)}`);
    this.name = "InvalidScannedAt";
  }
}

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
export type EventActionKind = "station_code" | "scanner_removed" | "import" | "stand_created" | "stand_changed" | "stand_deleted" | "panel_key" | "pool_opened" | "scanner_authorized" | "scanner_retired" | "scanner_discarded";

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

// ---------- La interfaz ----------

export interface Repo {
  // Eventos
  listEvents(): Promise<EventRecord[]>;
  getEventBySlug(slug: string): Promise<EventRecord | null>;
  getEventById(id: string): Promise<EventRecord | null>;
  createEvent(input: NewEvent): Promise<EventRecord>;
  /** Lo mismo, pero si ese slug ya lo tiene otro evento devuelve null en vez de fallar (crear desde una plantilla prueba otro). */
  createEventIfSlugFree(input: NewEvent): Promise<EventRecord | null>;
  resumeSample(id: string, proof: SampleProof): Promise<boolean>;
  supportsListOnly(): Promise<boolean>;
  updateEvent(id: string, patch: EventPatch): Promise<EventRecord>;

  // Tipos de entrada
  listTicketTypes(eventId: string): Promise<TicketType[]>;
  getTicketType(id: string): Promise<TicketType | null>;
  createTicketType(input: NewTicketType): Promise<TicketType>;
  updateTicketType(id: string, patch: TicketTypePatch): Promise<TicketType>;
  /** Le pone el contrato a una entrada que todavía no tiene. Devuelve false si otro ya se lo puso: ese no se pisa. */
  setTicketTypeContractIfEmpty(id: string, contractId: string): Promise<boolean>;
  /** Anota cómo salió el aviso a Pollar, solo si la entrada sigue con ese contrato. */
  setTicketTypePollarNotice(id: string, contractId: string, notice: PollarNotice): Promise<void>;
  /** Borra un tipo de entrada sin credenciales (el borrador de un evento). Con credenciales falla. */
  deleteTicketType(id: string): Promise<void>;

  // Beneficios: el catálogo del evento y qué trae cada entrada
  listBenefits(eventId: string): Promise<Benefit[]>;
  getBenefit(id: string): Promise<Benefit | null>;
  createBenefit(input: NewBenefit): Promise<Benefit>;
  updateBenefit(id: string, patch: BenefitPatch): Promise<Benefit>;
  /** Borra un beneficio sin canjes (el borrador de un evento), con lo que de él cuelga. */
  deleteBenefit(id: string): Promise<void>;
  /** Dice que la entrada trae ese beneficio, y con qué número se canjea en su contrato. */
  linkBenefit(ticketTypeId: string, benefitId: string, chainIndex: number): Promise<void>;
  listTicketTypeBenefits(ticketTypeId: string): Promise<TicketTypeBenefit[]>;
  /** Quita todos los beneficios de una entrada (para volver a numerarlos al editar el borrador). */
  clearTicketTypeBenefits(ticketTypeId: string): Promise<void>;

  // Personas
  getPersonById(id: string): Promise<Person | null>;
  getPersonByEmail(email: string): Promise<Person | null>;
  /** Las personas de esos correos (equivalentes según emailKey), de a tandas: una consulta por cada quinientos. */
  listPersonsByEmails(emails: readonly string[]): Promise<Person[]>;
  /**
   * Crea la persona, o devuelve la que ya tiene ese correo. A quien ya existe no se le cambia el nombre: si no,
   * cualquiera que escriba el correo de otra persona la renombraría en todos sus eventos.
   */
  upsertPerson(input: { name: string; email: string }): Promise<Person>;
  /** Pisa el nombre guardado. Solo con el correo confirmado: upsertPerson no lo cambia, porque el correo lo escribe cualquiera. */
  setPersonName(id: string, name: string): Promise<void>;

  // Pases
  createPass(input: NewPass): Promise<Pass>;
  getPass(id: string): Promise<Pass | null>;
  getPassView(id: string): Promise<PassView | null>;
  findPass(eventId: string, personId: string): Promise<Pass | null>;
  findPassByAccount(eventId: string, account: string): Promise<Pass | null>;
  /** Los pases de esa persona, y los que están a nombre de esa cuenta, en todos los eventos. */
  listPassesOf(owner: { personId: string | null; account: string }): Promise<Pass[]>;
  listPasses(eventId: string): Promise<Pass[]>;
  listRevokedPassIds(eventId: string): Promise<string[]>;
  /** null: la base todavía no tiene la migración 026. */
  revokePass(eventId: string, passId: string): Promise<boolean | null>;
  /** Los pases del evento con su persona, en una sola consulta (el escáner, la puerta, el panel y los CSV). */
  listPassesWithPerson(eventId: string): Promise<Array<{ pass: Pass; person: Person }>>;
  /** Si no quedan lugares. Con "issued" cuenta solo los que ya son de alguien, y no los que una inscripción tiene reservados. */
  eventFull(event: Pick<EventRecord, "id" | "capacity">, counting?: "issued"): Promise<boolean>;
  reserveIssue(pass: Pass, contract: string, account: string): Promise<IssueReservation | "sold_out" | "changed">;
  /** Las reservas del evento que siguen tomadas, cada una con su pase. */
  listReservations(eventId: string): Promise<Array<{ pass: Pass; reservation: IssueReservation }>>;
  /**
   * La reserva pasa a otro intento, o anota lo que está por mandar. Es la misma, sin soltar el lugar, y devuelve su ficha
   * nueva. Lanza si `id` ya no es la suya: otro intento siguió con ella.
   */
  renewIssue(passId: string, id: string, contract: string, account: string, txHash?: string): Promise<string>;
  /** Termina la reserva: activa la credencial y le da los canjes de su entrada, o (con null) suelta el lugar. */
  settleIssue(passId: string, id: string, activation: PassPatch | null): Promise<Pass>;
  updatePass(id: string, patch: PassPatch): Promise<Pass>;

  // Beneficios de cada pase
  listPassBenefits(passId: string): Promise<PassBenefit[]>;
  /** Los beneficios de todos los pases del evento, por id de pase, en una sola consulta. */
  listPassBenefitsByEvent(eventId: string): Promise<Map<string, PassBenefit[]>>;
  grantBenefit(passId: string, benefitId: string, source: GrantSource): Promise<void>;
  /** Otorga lo que trae la entrada del pase. */
  grantTicketBenefits(passId: string): Promise<PassBenefit[]>;

  // Check-ins (espejo de la cadena)
  /** Registra la entrada, o devuelve la que ya tenía ese clientId. Si el clientId es de otro pase u otro evento, lanza ClientIdTaken. */
  recordCheckIn(input: NewCheckIn, source?: "scan" | "chain"): Promise<CheckIn>;
  listCheckIns(eventId: string): Promise<CheckIn[]>;
  listCheckInsForPass(passId: string): Promise<CheckIn[]>;
  markCheckIn(id: string, mark: SyncMark): Promise<CheckIn>;

  // Canjes (espejo de la cadena)
  /** Registra el canje, o devuelve el que ya tenía ese clientId. Si el clientId es de otro pase, evento o beneficio, lanza ClientIdTaken. */
  recordRedemption(input: NewRedemption, source?: "scan" | "chain"): Promise<RecordedRedemption>;
  /**
   * Reserva un canje pendiente de forma atómica: mismo pase/beneficio no doble, o sin stock, no insertan.
   * Pase y beneficio deben ser del evento (invalid si no). Cuenta personas, como countRedeemed; null no tiene tope.
   * Reintentar el mismo clientId devuelve su fila, incluso doble o sincronizada; uno ajeno lanza ClientIdTaken.
   * No autoriza el puesto, el QR ni el derecho al beneficio: eso le toca a quien llama. No cambia la puerta.
   * El espejo offline sigue usando recordRedemption: una entrega ya hecha no se rechaza por el tope.
   */
  admitRedemption(input: NewRedemption): Promise<RedemptionAdmission>;
  listRedemptions(eventId: string): Promise<Redemption[]>;
  listRedemptionsForPass(passId: string): Promise<Redemption[]>;
  markRedemption(id: string, mark: SyncMark): Promise<Redemption>;
  /** Cuántas personas canjearon ese beneficio según el espejo (sin contar los dobles): para el tope de stock. */
  countRedeemed(benefitId: string): Promise<number>;

  // Cuentas de desarrollo (solo red de prueba)
  getDevAccount(personId: string): Promise<DevAccount | null>;
  saveDevAccount(input: Omit<DevAccount, "createdAt">): Promise<DevAccount>;
  markDevAccountFunded(personId: string): Promise<void>;

  // Cuentas propias (Pollar): la cuenta ligada a cada persona, los desafíos y las autorizaciones por firmar
  getWalletLink(personId: string): Promise<WalletLink | null>;
  getWalletLinkByAccount(publicKey: string): Promise<WalletLink | null>;
  /** Liga la cuenta a la persona. Si la persona ya tenía una o la cuenta ya era de otra, no cambia nada y devuelve false. */
  linkWallet(input: { personId: string; provider: WalletProvider; publicKey: string }): Promise<boolean>;
  /**
   * Liga la cuenta a la persona y suelta lo que cada una tenía ligado de antes. Solo con el correo confirmado: una liga
   * vieja pudo nacer de un correo escrito a mano. False si otro pedido se adelantó.
   */
  moveWalletLink(input: { personId: string; provider: WalletProvider; publicKey: string }): Promise<boolean>;
  createWalletChallenge(input: { id: string; publicKey: string; message: string; expiresAt: string }): Promise<WalletChallenge>;
  /** Lo marca usado y lo devuelve, solo si es de esa cuenta, no se usó y no venció. Si no, null. */
  useWalletChallenge(id: string, publicKey: string, at?: string): Promise<WalletChallenge | null>;
  createWalletAuthRequest(input: Omit<WalletAuthRequest, "createdAt" | "usedAt">): Promise<WalletAuthRequest>;
  /** Lo marca usado y lo devuelve, solo si no se usó y no venció. Si no, null. */
  useWalletAuthRequest(id: string, at?: string): Promise<WalletAuthRequest | null>;

  // Cuentas de organizador y sus sesiones (src/server/organizador.ts)
  getOrganizerById(id: string): Promise<Organizer | null>;
  getOrganizerByAccount(publicKey: string): Promise<Organizer | null>;
  /** Crea la cuenta de organizador, o actualiza la que ya tiene esa cuenta de Stellar: la última entrada y el nombre, si vino uno. */
  upsertOrganizer(input: { publicKey: string; provider: WalletProvider; name?: string }): Promise<Organizer>;
  createOrganizerSession(input: { id: string; organizerId: string; expiresAt: string }): Promise<OrganizerSession>;
  getOrganizerSession(id: string): Promise<OrganizerSession | null>;
  touchOrganizerSession(id: string, at: string): Promise<void>;
  deleteOrganizerSession(id: string): Promise<void>;
  /** Los eventos de esa cuenta, los más nuevos primero. */
  listEventsByOrganizer(organizerId: string): Promise<EventRecord[]>;
  /** Cuántos eventos creó esa cuenta desde `since` (ISO 8601): el tope de creación por día. */
  countEventsByOrganizerSince(organizerId: string, since: string): Promise<number>;
  /** Cuándo se creó cada evento con cuenta (de cualquier cuenta) desde `since`, de más viejo a más nuevo: el techo de todo Rumbo. */
  listAccountEventTimesSince(since: string): Promise<string[]>;

  // Equipos (la inscripción de la hackatón)
  /** Crea el equipo, o devuelve el que ya tenía ese nombre en el evento (sin importar mayúsculas). */
  createTeam(eventId: string, name: string): Promise<{ team: Team; created: boolean }>;
  getTeam(id: string): Promise<Team | null>;
  listTeams(eventId: string): Promise<Team[]>;
  /** Pone la credencial en el equipo. Si ya estaba en otro, lo cambia. */
  setPassTeam(passId: string, teamId: string): Promise<void>;
  getPassTeam(passId: string): Promise<Team | null>;
  listTeamPasses(teamId: string): Promise<Pass[]>;
  /** El equipo de cada credencial del evento que tiene uno. */
  listPassTeams(eventId: string): Promise<Array<{ passId: string; team: Team }>>;
  /** Saca la credencial de su equipo, si estaba en uno. */
  removePassTeam(passId: string): Promise<void>;
  /** Borra el equipo (sus integrantes quedan sin equipo). */
  deleteTeam(teamId: string): Promise<void>;
  /** Cambia el nombre del equipo. Si otro equipo del evento ya se llama así, la base lo rechaza. */
  renameTeam(teamId: string, name: string): Promise<Team | null>;

  // Importaciones de lista
  createImportRun(input: { eventId: string; source: string; summary: Record<string, unknown> }): Promise<ImportRun>;
  getImportRun(id: string): Promise<ImportRun | null>;
  updateImportRun(id: string, summary: Record<string, unknown>): Promise<ImportRun>;
  listPassesByImportRun(runId: string): Promise<Pass[]>;

  // Lo que se hizo en cada evento
  recordEventAction(input: NewEventAction): Promise<void>;
  /** Las últimas acciones del evento, de la más nueva a la más vieja. */
  listEventActions(eventId: string, limit?: number): Promise<EventAction[]>;

  // El informe
  getEventStats(eventId: string): Promise<EventStats>;
}

// ---------- Ayudantes ----------

const now = () => new Date().toISOString();
const str = (v: unknown): string => String(v);
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
/** SQLite guarda los booleanos como 1 y 0; Postgres los da como true y false. */
const bool = (v: unknown): boolean => v === true || Number(v) === 1;

/**
 * La hora de una lectura como se va a guardar: la que vino, si existe; la de ahora, si no vino. Una que no existe
 * (ver InvalidScannedAt) no se guarda por ningún camino.
 */
export function checkedScannedAt(value: string | undefined): string {
  if (value === undefined) return now();
  if (!isRealIsoDate(value)) throw new InvalidScannedAt(value);
  return value;
}

/**
 * Una fecha leída de la base, lista para mostrar. Si una fila quedó con una que no se puede leer (guardada antes
 * de que se validara, o un año que el driver de Postgres no sabe leer), vale la de respaldo: ninguna pantalla
 * revienta por una fila. scripts/sanear-fechas.mjs las lista y las borra.
 */
const readableOr = (value: unknown, fallback: unknown): string => (isReadableDate(value) ? value : str(fallback));

const VIAS: readonly ScanVia[] = ["live", "printed", "manual"];
const viaOf = (v: unknown): ScanVia | null => (VIAS.includes(v as ScanVia) ? (v as ScanVia) : null);

function rowToEvent(row: Row): EventRecord {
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

function rowToOrganizer(row: Row): Organizer {
  return {
    id: str(row.id),
    publicKey: str(row.public_key),
    provider: str(row.provider) as WalletProvider,
    name: str(row.name ?? ""),
    createdAt: str(row.created_at),
    lastLoginAt: str(row.last_login_at),
  };
}

function rowToOrganizerSession(row: Row): OrganizerSession {
  return { id: str(row.id), organizerId: str(row.organizer_id), createdAt: str(row.created_at), expiresAt: str(row.expires_at), lastSeenAt: str(row.last_seen_at) };
}

function rowToTicketType(row: Row): TicketType {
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

function rowToBenefit(row: Row): Benefit {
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

function rowToTeam(row: Row): Team {
  return { id: str(row.id), eventId: str(row.event_id), name: str(row.name), createdAt: str(row.created_at) };
}

function rowToImportRun(row: Row): ImportRun {
  return {
    id: str(row.id),
    eventId: str(row.event_id),
    source: str(row.source),
    summary: readJson<Record<string, unknown>>(row.summary),
    createdAt: str(row.created_at),
  };
}

function rowToEventAction(row: Row): EventAction {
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

function rowToWalletLink(row: Row): WalletLink {
  return { personId: str(row.person_id), provider: "pollar", publicKey: str(row.public_key), linkedAt: str(row.linked_at) };
}

function rowToPerson(row: Row): Person {
  return { id: str(row.id), name: str(row.name), email: str(row.email), createdAt: str(row.created_at) };
}

function rowToPass(row: Row): Pass {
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
function rowToReservation(row: Row): IssueReservation {
  const [contract, account] = JSON.parse(str(row.issue_target)) as [string, string];
  return { id: str(row.issue_id), retry: true, contract, account, txHash: strOrNull(row.tx_hash), sentAt: str(row.issue_reserved_at) };
}

function rowToCheckIn(row: Row): CheckIn {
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

function rowToRedemption(row: Row): Redemption {
  return { ...rowToCheckIn(row), benefitId: str(row.benefit_id) };
}

/** El contexto con el que se cifra la llave de una cuenta de prueba: solo se descifra en la fila de esa persona. */
const devSecretContext = (personId: string) => `dev_accounts.secret_key:${personId}`;

/**
 * El correo como se guarda: en minúsculas, sin espacios de los bordes, en forma NFKC (una "ａ" de ancho completo
 * es una "a") y sin los caracteres de formato invisibles (un espacio de ancho cero pegado al correo).
 */
export function normalizeEmail(email: string): string {
  return email.normalize("NFKC").replace(/\p{Cf}/gu, "").trim().toLowerCase();
}

/**
 * La clave con la que dos correos cuentan como la misma persona. Es el correo normalizado, salvo en Gmail
 * (gmail.com y googlemail.com), donde los puntos del local y lo que sigue a un "+" no cambian el buzón: el local
 * "a.na+rumbo" en googlemail.com y el local "ana" en gmail.com son la misma persona. El correo se guarda como lo escribió.
 */
export function emailKey(email: string): string {
  const clean = normalizeEmail(email);
  const at = clean.lastIndexOf("@");
  if (at < 0) return clean;
  const domain = clean.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return clean;
  const local = (clean.slice(0, at).split("+")[0] ?? "").replace(/\./g, "");
  return `${local}@gmail.com`;
}

/** De a cuántos valores va una consulta con IN (...): lejos del tope de parámetros de los dos motores. */
const IN_CHUNK = 500;

// ---------- La implementación ----------

/**
 * El repo sobre la capa de datos (src/server/base): las mismas sentencias para SQLite y para Postgres. Lo que
 * dos pedidos pueden hacer a la vez (el mismo clientId del escáner, el mismo correo, el mismo equipo) se escribe
 * con ON CONFLICT: en Postgres dos instancias llegan de verdad al mismo tiempo, y la base decide quién fue primero.
 */
export class SqlRepo implements Repo {
  readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /** UPDATE de las columnas dadas, por id. Sin columnas no hace nada. */
  private async update(table: string, id: string, columns: Record<string, SqlValue>): Promise<void> {
    const names = Object.keys(columns);
    if (names.length === 0) return;
    const sets = names.map((n) => `${n} = ?`).join(", ");
    await this.db.run(`UPDATE ${table} SET ${sets} WHERE id = ?`, [...names.map((n) => columns[n] as SqlValue), id]);
  }

  // Eventos

  async listEvents(): Promise<EventRecord[]> {
    return (await this.db.all("SELECT * FROM events ORDER BY starts_at ASC")).map(rowToEvent);
  }

  async getEventBySlug(slug: string): Promise<EventRecord | null> {
    const row = await this.db.one("SELECT * FROM events WHERE slug = ?", [slug]);
    return row ? rowToEvent(row) : null;
  }

  async getEventById(id: string): Promise<EventRecord | null> {
    const row = await this.db.one("SELECT * FROM events WHERE id = ?", [id]);
    return row ? rowToEvent(row) : null;
  }

  async createEvent(input: NewEvent): Promise<EventRecord> {
    const event = await this.insertEvent(input, false);
    if (!event) throw new Error(`Ya hay un evento con el slug ${input.slug}`);
    return event;
  }

  async createEventIfSlugFree(input: NewEvent): Promise<EventRecord | null> {
    return this.insertEvent(input, true);
  }

  /**
   * Con ifSlugFree, el choque con otro evento que se llevó el mismo slug entre que se miró y se escribió no es un
   * error de la base sino una fila que no entró: ON CONFLICT DO NOTHING, igual en SQLite y en Postgres.
   */
  private async insertEvent(input: NewEvent, ifSlugFree: boolean): Promise<EventRecord | null> {
    const id = randomUUID();
    // Sin la 038 todavía se pueden crear eventos comunes; con ella cuentan por defecto.
    const excluded = input.countsInMetrics === false;
    // Antes de la 043 se puede crear normalmente. No degradar una lista explícita a inscripción abierta.
    const restricted = input.listOnly === true;
    const inserted = await this.db.run(
      `INSERT INTO events (id, slug, name, description, starts_at, ends_at, timezone, place, venue, organizer_name,
         organizer_account, contract_id, capacity, created_at, template, published, team_signup, organizer_id${excluded ? ", counts_in_metrics" : ""}${restricted ? ", list_only" : ""})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${excluded ? ", ?" : ""}${restricted ? ", ?" : ""})${ifSlugFree ? " ON CONFLICT (slug) DO NOTHING" : ""}`,
      [
        id,
        input.slug,
        input.name,
        input.description ?? "",
        input.startsAt,
        input.endsAt ?? null,
        input.timezone ?? "America/La_Paz",
        input.place,
        input.venue ?? null,
        input.organizerName,
        input.organizerAccount ?? null,
        input.contractId ?? null,
        input.capacity ?? null,
        now(),
        input.template ?? null,
        input.published !== false,
        input.teamSignup === true,
        input.organizerId ?? null,
        ...(excluded ? [false] : []),
        ...(restricted ? [true] : []),
      ],
    );
    if (ifSlugFree && inserted === 0) return null;
    return (await this.getEventById(id))!;
  }

  /** Solo al retomar una muestra anterior: la dirección no prueba que sea del guion. */
  async resumeSample(id: string, proof: SampleProof): Promise<boolean> {
    const params: SqlValue[] = [id];
    let condition: string;
    if ("organizerAccount" in proof) {
      condition = "organizer_account = ?";
      params.push(proof.organizerAccount);
    } else if ("guided" in proof) {
      // Si se cortó antes de crear la puerta, solo se retoma si ya nació excluida.
      condition = `NOT counts_in_metrics OR (capacity = ?
        AND ((name = ? AND description = ? AND organizer_name = ?) OR (name = ? AND description = ? AND organizer_name = ?))
        AND EXISTS (SELECT 1 FROM event_gates WHERE event_id = events.id AND auto_authorize))`;
      params.push(GUIDED_CAPACITY);
      for (const sample of [GUIDED_SAMPLE.es, GUIDED_SAMPLE.en]) params.push(sample.name, sample.description, sample.organizer);
    } else {
      // El contrato puede haber cambiado (--refresh), ser propio o faltar. En ese caso
      // exigimos las dos entradas originales además de los textos, en el mismo idioma.
      const event = await this.getEventById(id);
      const original = Object.values(SEED_SAMPLE).find((s) => event?.name === s.name && event.description === s.description && event.organizerName === s.organizer);
      condition = "slug = ? AND NOT counts_in_metrics";
      params.push(SEED_SLUG);
      if (original) {
        condition = `slug = ? AND (NOT counts_in_metrics OR (
          name = ? AND description = ? AND organizer_name = ? AND (contract_id = ? OR (
            (SELECT COUNT(*) FROM ticket_types WHERE event_id = events.id) = 2
            AND EXISTS (SELECT 1 FROM ticket_types WHERE event_id = events.id AND name = ? AND price_usdc = 0 AND sort_order = 0)
            AND EXISTS (SELECT 1 FROM ticket_types WHERE event_id = events.id AND name = ? AND price_usdc = 10 AND sort_order = 1)
          ))))`;
        params.push(original.name, original.description, original.organizer, proof.seedContract, original.free, original.paid);
      }
    }
    return (await this.db.run(`UPDATE events SET counts_in_metrics = FALSE WHERE id = ? AND organizer_id IS NULL AND (${condition})`, params)) === 1;
  }

  // En Postgres la 043 puede llegar después del despliegue. No cachear su ausencia.
  async supportsListOnly(): Promise<boolean> {
    if (this.db.dialect !== "postgres") return true;
    return Boolean(await this.db.one(
      "SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = 'events'::regclass AND attname = 'list_only' AND NOT attisdropped",
    ));
  }

  async updateEvent(id: string, patch: EventPatch): Promise<EventRecord> {
    const columns: Record<string, SqlValue> = {};
    if (patch.name !== undefined) columns.name = patch.name;
    if (patch.description !== undefined) columns.description = patch.description;
    if (patch.startsAt !== undefined) columns.starts_at = patch.startsAt;
    if (patch.endsAt !== undefined) columns.ends_at = patch.endsAt;
    if (patch.timezone !== undefined) columns.timezone = patch.timezone;
    if (patch.place !== undefined) columns.place = patch.place;
    if (patch.venue !== undefined) columns.venue = patch.venue;
    if (patch.organizerName !== undefined) columns.organizer_name = patch.organizerName;
    if (patch.organizerAccount !== undefined) columns.organizer_account = patch.organizerAccount;
    if (patch.contractId !== undefined) columns.contract_id = patch.contractId;
    if (patch.capacity !== undefined) columns.capacity = patch.capacity;
    if (patch.template !== undefined) columns.template = patch.template;
    if (patch.published !== undefined) columns.published = patch.published;
    if (patch.teamSignup !== undefined) columns.team_signup = patch.teamSignup;
    if (patch.listOnly !== undefined) columns.list_only = patch.listOnly;
    if (patch.organizerId !== undefined) columns.organizer_id = patch.organizerId;
    await this.update("events", id, columns);
    const event = await this.getEventById(id);
    if (!event) throw new Error(`No existe el evento ${id}`);
    return event;
  }

  // Tipos de entrada

  async listTicketTypes(eventId: string): Promise<TicketType[]> {
    return (await this.db.all("SELECT * FROM ticket_types WHERE event_id = ? ORDER BY sort_order, price_usdc", [eventId])).map(rowToTicketType);
  }

  async getTicketType(id: string): Promise<TicketType | null> {
    const row = await this.db.one("SELECT * FROM ticket_types WHERE id = ?", [id]);
    return row ? rowToTicketType(row) : null;
  }

  async createTicketType(input: NewTicketType): Promise<TicketType> {
    const id = randomUUID();
    await this.db.run(
      "INSERT INTO ticket_types (id, event_id, name, price_usdc, contract_id, sort_order, credential_kind, template_slot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [id, input.eventId, input.name, input.priceUsdc ?? 0, input.contractId ?? null, input.sortOrder ?? 0, input.credentialKind ?? "attendee", input.templateSlot ?? null],
    );
    return (await this.getTicketType(id))!;
  }

  async updateTicketType(id: string, patch: TicketTypePatch): Promise<TicketType> {
    const columns: Record<string, SqlValue> = {};
    if (patch.name !== undefined) columns.name = patch.name;
    if (patch.priceUsdc !== undefined) columns.price_usdc = patch.priceUsdc;
    // El aviso a Pollar era del contrato de antes: con otro (o ninguno), no vale.
    if (patch.contractId !== undefined) {
      columns.contract_id = patch.contractId;
      columns.pollar_notice = null;
    }
    if (patch.sortOrder !== undefined) columns.sort_order = patch.sortOrder;
    if (patch.credentialKind !== undefined) columns.credential_kind = patch.credentialKind;
    await this.update("ticket_types", id, columns);
    const ticketType = await this.getTicketType(id);
    if (!ticketType) throw new Error(`No existe el tipo de entrada ${id}`);
    return ticketType;
  }

  async setTicketTypeContractIfEmpty(id: string, contractId: string): Promise<boolean> {
    return (await this.db.run("UPDATE ticket_types SET contract_id = ? WHERE id = ? AND contract_id IS NULL", [contractId, id])) === 1;
  }

  async setTicketTypePollarNotice(id: string, contractId: string, notice: PollarNotice): Promise<void> {
    await this.db.run("UPDATE ticket_types SET pollar_notice = ? WHERE id = ? AND contract_id = ?", [notice, id, contractId]);
  }

  async deleteTicketType(id: string): Promise<void> {
    // passes.ticket_type_id no se borra en cascada: con credenciales, la base se niega y el error sube.
    await this.db.run("DELETE FROM ticket_types WHERE id = ?", [id]);
  }

  // Beneficios

  async listBenefits(eventId: string): Promise<Benefit[]> {
    return (await this.db.all("SELECT * FROM benefits WHERE event_id = ? ORDER BY sort_order, name", [eventId])).map(rowToBenefit);
  }

  async getBenefit(id: string): Promise<Benefit | null> {
    const row = await this.db.one("SELECT * FROM benefits WHERE id = ?", [id]);
    return row ? rowToBenefit(row) : null;
  }

  async createBenefit(input: NewBenefit): Promise<Benefit> {
    const id = randomUUID();
    await this.db.run(
      "INSERT INTO benefits (id, event_id, name, kind, station, sort_order, template_key, stock) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [id, input.eventId, input.name, input.kind, input.station ?? null, input.sortOrder ?? 0, input.templateKey ?? null, input.stock ?? null],
    );
    return (await this.getBenefit(id))!;
  }

  async updateBenefit(id: string, patch: BenefitPatch): Promise<Benefit> {
    const columns: Record<string, SqlValue> = {};
    if (patch.name !== undefined) columns.name = patch.name;
    if (patch.station !== undefined) columns.station = patch.station;
    if (patch.sortOrder !== undefined) columns.sort_order = patch.sortOrder;
    if (patch.stock !== undefined) columns.stock = patch.stock;
    await this.update("benefits", id, columns);
    const benefit = await this.getBenefit(id);
    if (!benefit) throw new Error(`No existe el beneficio ${id}`);
    return benefit;
  }

  async deleteBenefit(id: string): Promise<void> {
    // redemptions.benefit_id no se borra en cascada: con canjes, la base se niega y el error sube.
    await this.db.run("DELETE FROM benefits WHERE id = ?", [id]);
  }

  async clearTicketTypeBenefits(ticketTypeId: string): Promise<void> {
    await this.db.run("DELETE FROM ticket_type_benefits WHERE ticket_type_id = ?", [ticketTypeId]);
  }

  async linkBenefit(ticketTypeId: string, benefitId: string, chainIndex: number): Promise<void> {
    await this.db.run(
      `INSERT INTO ticket_type_benefits (ticket_type_id, benefit_id, chain_index) VALUES (?, ?, ?)
       ON CONFLICT (ticket_type_id, benefit_id) DO UPDATE SET chain_index = excluded.chain_index`,
      [ticketTypeId, benefitId, chainIndex],
    );
  }

  async listTicketTypeBenefits(ticketTypeId: string): Promise<TicketTypeBenefit[]> {
    const rows = await this.db.all(
      `SELECT b.*, ttb.chain_index FROM benefits b JOIN ticket_type_benefits ttb ON ttb.benefit_id = b.id
       WHERE ttb.ticket_type_id = ? ORDER BY ttb.chain_index`,
      [ticketTypeId],
    );
    return rows.map((row) => ({ ...rowToBenefit(row), chainIndex: num(row.chain_index) }));
  }

  // Personas

  async getPersonById(id: string): Promise<Person | null> {
    const row = await this.db.one("SELECT * FROM persons WHERE id = ?", [id]);
    return row ? rowToPerson(row) : null;
  }

  // Se busca por la clave (emailKey) y también por el correo tal cual: las personas de antes de la migración 013
  // tienen como clave su correo, que en Gmail puede no ser la clave que se calcula hoy.
  async getPersonByEmail(email: string): Promise<Person | null> {
    const row = await this.db.one("SELECT * FROM persons WHERE email_key = ? OR email = ? ORDER BY created_at LIMIT 1", [emailKey(email), normalizeEmail(email)]);
    return row ? rowToPerson(row) : null;
  }

  async listPersonsByEmails(emails: readonly string[]): Promise<Person[]> {
    const keys = [...new Set(emails.map(emailKey))];
    const plain = [...new Set(emails.map(normalizeEmail))];
    const found = new Map<string, Person>();
    for (let i = 0; i < Math.max(keys.length, plain.length); i += IN_CHUNK) {
      const k = keys.slice(i, i + IN_CHUNK);
      const p = plain.slice(i, i + IN_CHUNK);
      const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");
      const where = [k.length ? `email_key IN (${marks(k.length)})` : "", p.length ? `email IN (${marks(p.length)})` : ""].filter(Boolean).join(" OR ");
      if (!where) continue;
      for (const row of await this.db.all(`SELECT * FROM persons WHERE ${where} ORDER BY created_at`, [...k, ...p])) {
        const person = rowToPerson(row);
        if (!found.has(person.id)) found.set(person.id, person);
      }
    }
    return [...found.values()];
  }

  async upsertPerson(input: { name: string; email: string }): Promise<Person> {
    const email = normalizeEmail(input.email);
    const name = input.name.trim();
    const existing = await this.getPersonByEmail(email);
    if (existing) {
      // El nombre nuevo se descarta: quien ya existe conserva el suyo. Solo se completa si estaba vacío.
      if (name && !existing.name.trim()) await this.db.run("UPDATE persons SET name = ? WHERE id = ?", [name, existing.id]);
      return (await this.getPersonById(existing.id))!;
    }
    // Sin nombrar el índice del conflicto: puede chocar la clave o el correo tal cual (una persona de antes).
    const inserted = await this.db.one("INSERT INTO persons (id, name, email, email_key, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING *", [
      randomUUID(),
      name,
      email,
      emailKey(email),
      now(),
    ]);
    if (inserted) return rowToPerson(inserted);
    // Otro pedido creó a la misma persona entre la lectura y la escritura: ahora existe, y se sigue con ella.
    const again = await this.getPersonByEmail(email);
    if (!again) throw new Error("No se pudo guardar a la persona: el correo choca con otra fila que no se encuentra");
    return again;
  }

  async setPersonName(id: string, name: string): Promise<void> {
    if (name.trim()) await this.db.run("UPDATE persons SET name = ? WHERE id = ?", [name.trim(), id]);
  }

  // Pases

  async createPass(input: NewPass): Promise<Pass> {
    const status = input.status ?? "pending";
    const at = now();
    // Una sola sentencia por pase (una importación crea cientos). Si el id de ocho letras choca con uno que ya
    // existe (40 bits de azar: casi nunca), el ON CONFLICT (id) no inserta nada y se prueba con otro; chocar en
    // (event_id, person_id) sigue siendo el error de siempre, que quien llama sabe tratar.
    for (;;) {
      const inserted = await this.db.one(
        `INSERT INTO passes (id, event_id, person_id, ticket_type_id, account, status, created_at, activated_at, diet, import_run_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING *`,
        [newPassId(), input.eventId, input.personId, input.ticketTypeId, input.account ?? null, status, at, status === "pending" ? null : at, input.diet ?? null, input.importRunId ?? null],
      );
      if (inserted) return rowToPass(inserted);
    }
  }

  async getPass(id: string): Promise<Pass | null> {
    const row = await this.db.one("SELECT * FROM passes WHERE id = ?", [id]);
    return row ? rowToPass(row) : null;
  }

  async getPassView(id: string): Promise<PassView | null> {
    const pass = await this.getPass(id);
    if (!pass) return null;
    const [person, event, ticketType, benefits] = await Promise.all([
      this.getPersonById(pass.personId),
      this.getEventById(pass.eventId),
      this.getTicketType(pass.ticketTypeId),
      this.listPassBenefits(pass.id),
    ]);
    if (!person || !event || !ticketType) return null;
    return { pass, person, event, ticketType, benefits, contractId: ticketType.contractId ?? event.contractId };
  }

  async findPass(eventId: string, personId: string): Promise<Pass | null> {
    const row = await this.db.one("SELECT * FROM passes WHERE event_id = ? AND person_id = ?", [eventId, personId]);
    return row ? rowToPass(row) : null;
  }

  async findPassByAccount(eventId: string, account: string): Promise<Pass | null> {
    const row = await this.db.one("SELECT * FROM passes WHERE event_id = ? AND account = ?", [eventId, account]);
    return row ? rowToPass(row) : null;
  }

  async listPassesOf(owner: { personId: string | null; account: string }): Promise<Pass[]> {
    const rows =
      owner.personId === null
        ? await this.db.all("SELECT * FROM passes WHERE account = ? ORDER BY created_at DESC", [owner.account])
        : await this.db.all("SELECT * FROM passes WHERE person_id = ? OR account = ? ORDER BY created_at DESC", [owner.personId, owner.account]);
    return rows.map(rowToPass);
  }

  /** Postgres se migra aparte del despliegue. Consultar la tabla real, sin cachear la ausencia
   * ni confundir errores de conexión o permisos con un esquema anterior. SQLite migra al abrir. */
  private async supportsRevocation(): Promise<boolean> {
    if (this.db.dialect !== "postgres") return true;
    return Boolean(await this.db.one(
      "SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = 'passes'::regclass AND attname = 'revoked_at' AND NOT attisdropped",
    ));
  }

  async listRevokedPassIds(eventId: string): Promise<string[]> {
    if (!await this.supportsRevocation()) return [];
    return (await this.db.all("SELECT id FROM passes WHERE event_id = ? AND revoked_at IS NOT NULL", [eventId])).map((r) => str(r.id));
  }

  async revokePass(eventId: string, passId: string): Promise<boolean | null> {
    if (!await this.supportsRevocation()) return null;
    return Boolean(await this.db.one(
      "UPDATE passes SET revoked_at = COALESCE(revoked_at, ?) WHERE event_id = ? AND id = ? AND status != 'pending' RETURNING id",
      [now(), eventId, passId],
    ));
  }

  async listPasses(eventId: string): Promise<Pass[]> {
    return (await this.db.all("SELECT * FROM passes WHERE event_id = ? ORDER BY created_at", [eventId])).map(rowToPass);
  }

  async listPassesWithPerson(eventId: string): Promise<Array<{ pass: Pass; person: Person }>> {
    const rows = await this.db.all(
      `SELECT p.*, per.id AS person_id, per.name AS person_name, per.email AS person_email, per.created_at AS person_created_at
       FROM passes p JOIN persons per ON per.id = p.person_id WHERE p.event_id = ? ORDER BY p.created_at`,
      [eventId],
    );
    return rows.map((row) => ({
      pass: rowToPass(row),
      person: { id: str(row.person_id), name: str(row.person_name), email: str(row.person_email), createdAt: str(row.person_created_at) },
    }));
  }

  /** La baja no deshace la emisión. Sólo los pendientes que ya se están enviando ocupan lugar. */
  async eventFull(event: Pick<EventRecord, "id" | "capacity">, counting?: "issued"): Promise<boolean> {
    if (!event.capacity || event.capacity <= 0) return false;
    const kinds = CREDENTIAL_KINDS.filter(isPublicKind);
    const count = await this.db.one(
      `SELECT COUNT(*) AS issued FROM passes p JOIN ticket_types t ON t.id = p.ticket_type_id
       WHERE p.event_id = ? AND (p.status <> 'pending'${counting === "issued" ? "" : ` OR ${this.issueId} IS NOT NULL`})
         AND t.credential_kind IN (${kinds.map(() => "?").join(", ")})`,
      [event.id, ...kinds],
    );
    return Number(count?.issued) >= event.capacity;
  }

  /** Lo que se mira antes de emitir también funciona mientras se aplica la 035. Sin ella reserveIssue no emite. */
  private get issueId(): string {
    return this.db.dialect === "postgres" ? "to_jsonb(p)->>'issue_id'" : "p.issue_id";
  }

  async listReservations(eventId: string): Promise<Array<{ pass: Pass; reservation: IssueReservation }>> {
    const rows = await this.db.all(`SELECT p.* FROM passes p WHERE p.event_id = ? AND p.status = 'pending' AND ${this.issueId} IS NOT NULL ORDER BY p.created_at`, [eventId]);
    return rows.map((row) => ({ pass: rowToPass(row), reservation: rowToReservation(row) }));
  }

  /** Conteo y reserva se confirman antes de enviar. */
  async reserveIssue(pass: Pass, contract: string, account: string): Promise<IssueReservation | "sold_out" | "changed"> {
    return this.db.transaction(async (tx) => {
      const lock = tx.dialect === "postgres" ? " FOR UPDATE" : ""; // SQLite: BEGIN IMMEDIATE
      const event = await tx.one(`SELECT capacity FROM events WHERE id = ?${lock}`, [pass.eventId]);
      const row = await tx.one(`SELECT * FROM passes WHERE id = ?${lock}`, [pass.id]);
      if (row && !Object.hasOwn(row, "issue_id")) throw new Error("A la base le falta la migración 035-reserva-emision.sql: sin ella no se emite ninguna credencial (pnpm db:migrate)");
      if (!event || !row) return "changed";
      const current = rowToPass(row);
      if (current.status !== "pending" || current.eventId !== pass.eventId || current.ticketTypeId !== pass.ticketTypeId || current.importRunId !== pass.importRunId) return "changed";
      const repo = new SqlRepo(tx);
      const type = await repo.getTicketType(current.ticketTypeId);
      if (!type || type.eventId !== pass.eventId) return "changed";
      if (current.issuing) {
        const reservation = rowToReservation(row);
        return reservation.contract === contract ? reservation : "changed";
      }
      if (isPublicKind(type.credentialKind) && await repo.eventFull({ id: pass.eventId, capacity: numOrNull(event.capacity) })) return "sold_out";
      const id = randomUUID();
      const at = now();
      await tx.run("UPDATE passes SET issue_id = ?, issue_target = ?, issue_reserved_at = ?, tx_hash = NULL WHERE id = ?", [id, JSON.stringify([contract, account]), at, pass.id]);
      return { id, retry: false, contract, account, txHash: null, sentAt: at };
    });
  }

  async renewIssue(passId: string, id: string, contract: string, account: string, txHash?: string): Promise<string> {
    const renewed = randomUUID();
    const changed = await this.db.run("UPDATE passes SET issue_id = ?, issue_target = ?, issue_reserved_at = ?, tx_hash = ? WHERE id = ? AND status = 'pending' AND issue_id = ?", [
      renewed,
      JSON.stringify([contract, account]),
      now(),
      txHash ?? null,
      passId,
      id,
    ]);
    if (!changed) throw new Error("La reserva de emisión cambió");
    return renewed;
  }

  /**
   * No hay hueco entre soltar la reserva y activar, ni entre activar y dar los canjes: si el servidor se corta después, quien
   * contesta es otro pedido, que ya no los daría. Una respuesta demorada no toca otro intento.
   */
  async settleIssue(passId: string, id: string, activation: PassPatch | null): Promise<Pass> {
    return this.db.transaction(async (tx) => {
      const row = await tx.one(
        `UPDATE passes SET issue_id = NULL, issue_target = NULL, issue_reserved_at = NULL${activation ? "" : ", tx_hash = NULL"} WHERE id = ? AND status = 'pending' AND issue_id = ? RETURNING *`,
        [passId, id],
      );
      if (!row) throw new Error("La reserva de emisión cambió");
      if (!activation) return rowToPass(row);
      const repo = new SqlRepo(tx);
      const pass = await repo.updatePass(passId, { ...activation, status: "active" });
      await repo.grantTicketBenefits(passId);
      return pass;
    });
  }

  async updatePass(id: string, patch: PassPatch): Promise<Pass> {
    if (patch.ticketTypeId !== undefined || patch.importRunId !== undefined) {
      // Tipo e importación cambian juntos o no cambian. Una reserva congela ambos hasta conciliar. Vencida, otra importación
      // la puede retomar, pero con el tipo que tenía: si la credencial llegó a la red, está en ese contrato.
      // La versión anterior de Postgres no tiene la columna: sin la 035 no se emite ni se reasigna.
      if (this.db.dialect === "postgres") {
        const row = await this.db.one("SELECT * FROM passes WHERE id = ?", [id]);
        if (row && !Object.hasOwn(row, "issue_id")) return rowToPass(row);
      }
      const onlyOwn = patch.importRunId === undefined ? " AND import_run_id IS NULL" : "";
      const changed = await this.db.run(
        `UPDATE passes SET ticket_type_id = CASE WHEN issue_id IS NULL THEN COALESCE(?, ticket_type_id) ELSE ticket_type_id END, import_run_id = COALESCE(?, import_run_id)
         WHERE id = ? AND status = 'pending' AND (issue_id IS NULL OR issue_reserved_at < ?)${onlyOwn}`,
        [patch.ticketTypeId ?? null, patch.importRunId ?? null, id, issueCutoff()],
      );
      if (!changed) {
        const pass = await this.getPass(id);
        if (!pass) throw new Error(`No existe el pase ${id}`);
        return pass;
      }
    }
    const columns: Record<string, SqlValue> = {};
    if (patch.account !== undefined) columns.account = patch.account;
    if (patch.diet !== undefined) columns.diet = patch.diet;
    if (patch.status !== undefined) {
      columns.status = patch.status;
      if (patch.status === "checked_in" && patch.checkedInAt === undefined) columns.checked_in_at = now();
    }
    if (patch.txHash !== undefined) columns.tx_hash = patch.txHash;
    if (patch.chainNumber !== undefined) columns.chain_number = patch.chainNumber;
    if (patch.activatedAt !== undefined) columns.activated_at = patch.activatedAt;
    if (patch.checkedInAt !== undefined) columns.checked_in_at = patch.checkedInAt;
    if (patch.contactConsent !== undefined) {
      columns.contact_consent = patch.contactConsent;
      columns.contact_consent_at = patch.contactConsent ? now() : null;
    }
    await this.update("passes", id, columns);
    // La hora de activación se fija una sola vez: al pasar a entrada no se vuelve a escribir, o la credencial
    // cambiaba de lugar entre las del evento justo delante de la persona.
    if (patch.status !== undefined && patch.status !== "pending" && patch.activatedAt === undefined) {
      await this.db.run("UPDATE passes SET activated_at = COALESCE(activated_at, ?) WHERE id = ?", [now(), id]);
    }
    const pass = await this.getPass(id);
    if (!pass) throw new Error(`No existe el pase ${id}`);
    return pass;
  }

  // Beneficios de cada pase

  async listPassBenefits(passId: string): Promise<PassBenefit[]> {
    const rows = await this.db.all(
      `SELECT b.*, pb.source, pb.granted_at, ttb.chain_index
       FROM pass_benefits pb
       JOIN benefits b ON b.id = pb.benefit_id
       JOIN passes p ON p.id = pb.pass_id
       LEFT JOIN ticket_type_benefits ttb ON ttb.benefit_id = b.id AND ttb.ticket_type_id = p.ticket_type_id
       WHERE pb.pass_id = ? ORDER BY b.sort_order, b.name`,
      [passId],
    );
    return rows.map((row) => ({
      ...rowToBenefit(row),
      source: str(row.source) as GrantSource,
      grantedAt: str(row.granted_at),
      chainIndex: numOrNull(row.chain_index),
    }));
  }

  async listPassBenefitsByEvent(eventId: string): Promise<Map<string, PassBenefit[]>> {
    const rows = await this.db.all(
      `SELECT b.*, pb.pass_id, pb.source, pb.granted_at, ttb.chain_index
       FROM pass_benefits pb
       JOIN benefits b ON b.id = pb.benefit_id
       JOIN passes p ON p.id = pb.pass_id
       LEFT JOIN ticket_type_benefits ttb ON ttb.benefit_id = b.id AND ttb.ticket_type_id = p.ticket_type_id
       WHERE p.event_id = ? ORDER BY b.sort_order, b.name`,
      [eventId],
    );
    const byPass = new Map<string, PassBenefit[]>();
    for (const row of rows) {
      const list = byPass.get(str(row.pass_id)) ?? [];
      list.push({ ...rowToBenefit(row), source: str(row.source) as GrantSource, grantedAt: str(row.granted_at), chainIndex: numOrNull(row.chain_index) });
      byPass.set(str(row.pass_id), list);
    }
    return byPass;
  }

  async grantBenefit(passId: string, benefitId: string, source: GrantSource): Promise<void> {
    await this.db.run("INSERT INTO pass_benefits (pass_id, benefit_id, source, granted_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", [passId, benefitId, source, now()]);
  }

  async grantTicketBenefits(passId: string): Promise<PassBenefit[]> {
    const pass = await this.getPass(passId);
    if (!pass) throw new Error(`No existe el pase ${passId}`);
    // Los premios no vienen con la entrada: se ganan (el sorteo, la ruta de stands, un equipo que gana).
    for (const benefit of await this.listTicketTypeBenefits(pass.ticketTypeId)) if (benefit.kind !== "prize") await this.grantBenefit(passId, benefit.id, "ticket");
    return this.listPassBenefits(passId);
  }

  // Check-ins

  /** El registro que ya tenía ese clientId, si es de lo mismo. Si es de otra cosa, ClientIdTaken. */
  private sameCheckIn(existing: Row, input: NewCheckIn): CheckIn {
    if (str(existing.event_id) !== input.eventId || str(existing.pass_id) !== input.passId) throw new ClientIdTaken(input.clientId as string);
    return rowToCheckIn(existing);
  }

  async recordCheckIn(input: NewCheckIn, source: "scan" | "chain" = "scan"): Promise<CheckIn> {
    // El contraste con la cadena recupera historia, no admite una lectura nueva.
    if (source === "chain") return this.saveCheckIn(input, true);
    return this.db.transaction(async (tx) => {
      const access = await lockPassForScan(tx, input.passId);
      return new SqlRepo(tx).saveCheckIn(input, access === "allowed");
    });
  }

  private async saveCheckIn(input: NewCheckIn, allowed: boolean): Promise<CheckIn> {
    const scannedAt = checkedScannedAt(input.scannedAt);
    if (input.clientId) {
      const existing = await this.db.one("SELECT * FROM checkins WHERE client_id = ?", [input.clientId]);
      if (existing) return this.sameCheckIn(existing, input);
    }
    if (!allowed) throw new RevokedPass();
    const at = now();
    const inserted = await this.db.one(
      "INSERT INTO checkins (id, client_id, event_id, pass_id, scanner_id, scanned_at, received_at, via, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (client_id) DO NOTHING RETURNING *",
      [randomUUID(), input.clientId ?? null, input.eventId, input.passId, input.scannerId ?? null, scannedAt, at, input.via ?? null, at],
    );
    if (inserted) return rowToCheckIn(inserted);
    // Otro pedido con el mismo clientId llegó entre la lectura y la escritura: se devuelve el suyo.
    return this.sameCheckIn((await this.db.one("SELECT * FROM checkins WHERE client_id = ?", [input.clientId as string]))!, input);
  }

  async listCheckIns(eventId: string): Promise<CheckIn[]> {
    return (await this.db.all("SELECT * FROM checkins WHERE event_id = ? ORDER BY scanned_at", [eventId])).map(rowToCheckIn);
  }

  async listCheckInsForPass(passId: string): Promise<CheckIn[]> {
    return (await this.db.all("SELECT * FROM checkins WHERE pass_id = ? ORDER BY scanned_at", [passId])).map(rowToCheckIn);
  }

  async markCheckIn(id: string, mark: SyncMark): Promise<CheckIn> {
    await this.update("checkins", id, syncColumns(mark));
    const row = await this.db.one("SELECT * FROM checkins WHERE id = ?", [id]);
    if (!row) throw new Error(`No existe el check-in ${id}`);
    return rowToCheckIn(row);
  }

  // Canjes

  private sameRedemption(existing: Row, input: NewRedemption): Redemption {
    const same = str(existing.event_id) === input.eventId && str(existing.pass_id) === input.passId && str(existing.benefit_id) === input.benefitId;
    if (!same) throw new ClientIdTaken(input.clientId as string);
    return rowToRedemption(existing);
  }

  async recordRedemption(input: NewRedemption, source: "scan" | "chain" = "scan"): Promise<RecordedRedemption> {
    // El contraste con la cadena recupera historia, no admite una lectura nueva.
    if (source === "chain") return this.saveRedemption(input, true);
    return this.db.transaction(async (tx) => {
      const repo = new SqlRepo(tx);
      const access = await lockPassForScan(tx, input.passId);
      // Pase y después beneficio, como admitRedemption. SQLite ya tomó el turno de escritura.
      if (tx.dialect === "postgres") await tx.one("SELECT id FROM benefits WHERE id = ? FOR UPDATE", [input.benefitId]);
      const row = await repo.saveRedemption(input, access === "allowed");
      return { ...row, used: await repo.countRedeemed(input.benefitId) };
    });
  }

  private async saveRedemption(input: NewRedemption, allowed: boolean): Promise<Redemption> {
    const scannedAt = checkedScannedAt(input.scannedAt);
    if (input.clientId) {
      const existing = await this.db.one("SELECT * FROM redemptions WHERE client_id = ?", [input.clientId]);
      if (existing) return this.sameRedemption(existing, input);
    }
    if (!allowed) throw new RevokedPass();
    const inserted = await this.insertRedemption(input, scannedAt);
    if (inserted) return rowToRedemption(inserted);
    return this.sameRedemption((await this.db.one("SELECT * FROM redemptions WHERE client_id = ?", [input.clientId as string]))!, input);
  }

  /** Un solo escritor conserva ids, fechas, metadatos e idempotencia para el espejo y la admisión. */
  private async insertRedemption(input: NewRedemption, scannedAt: string, admission = false): Promise<Row | null> {
    const at = now();
    const guard = admission ? `
      FROM benefits b WHERE b.id = ? AND b.event_id = ?
      AND EXISTS (SELECT 1 FROM passes p WHERE p.id = ? AND p.event_id = b.event_id)
      AND NOT EXISTS (SELECT 1 FROM redemptions r WHERE r.pass_id = ? AND r.benefit_id = b.id AND r.duplicate = FALSE)
      AND (b.stock IS NULL OR (SELECT COUNT(DISTINCT r.pass_id) FROM redemptions r
                              WHERE r.benefit_id = b.id AND r.duplicate = FALSE) < b.stock)` : "";
    return this.db.one(
      `INSERT INTO redemptions (id, client_id, event_id, pass_id, benefit_id, scanner_id, scanned_at, received_at, via, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? ${guard} ON CONFLICT (client_id) DO NOTHING RETURNING *`,
      [randomUUID(), input.clientId ?? null, input.eventId, input.passId, input.benefitId, input.scannerId ?? null, scannedAt, at, input.via ?? null, at,
        ...(admission ? [input.benefitId, input.eventId, input.passId, input.passId] : [])],
    );
  }

  async admitRedemption(input: NewRedemption): Promise<RedemptionAdmission> {
    const scannedAt = checkedScannedAt(input.scannedAt);
    return this.db.transaction(async (tx) => {
      const repo = new SqlRepo(tx);
      // Siempre pase antes que beneficio, como al sincronizar el canje con sus claves foráneas.
      const access = await lockPassForScan(tx, input.passId, input.eventId);
      // En Postgres el candado vive hasta el commit y es otra sentencia: el INSERT ve lo que confirmó
      // quien tenía la fila antes (READ COMMITTED). También sin tope: dos lecturas del mismo pase no entran.
      // SQLite ya toma el turno de escritura con BEGIN IMMEDIATE en la capa de base.
      const benefit = await tx.one(
        `SELECT id FROM benefits WHERE id = ? AND event_id = ?${tx.dialect === "postgres" ? " FOR UPDATE" : ""}`,
        [input.benefitId, input.eventId],
      );
      const replay = async (): Promise<RedemptionAdmission | null> => {
        if (input.clientId == null) return null;
        const existing = await tx.one("SELECT * FROM redemptions WHERE client_id = ?", [input.clientId]);
        return existing ? { status: "accepted", redemption: repo.sameRedemption(existing, input) } : null;
      };
      const existing = await replay();
      if (existing) return existing;
      if (!benefit) return { status: "invalid" };
      if (access !== "allowed") return { status: access };
      const inserted = await repo.insertRedemption(input, scannedAt, true);
      if (inserted) return { status: "accepted", redemption: rowToRedemption(inserted) };
      // Otro beneficio pudo usar el mismo clientId mientras esperábamos: nunca devolver una fila ajena.
      const raced = await replay();
      if (raced) return raced;
      const duplicate = await tx.one(
        "SELECT * FROM redemptions WHERE pass_id = ? AND benefit_id = ? AND duplicate = FALSE ORDER BY scanned_at LIMIT 1",
        [input.passId, input.benefitId],
      );
      return duplicate ? { status: "duplicate", at: rowToRedemption(duplicate).scannedAt } : { status: "exhausted" };
    });
  }

  async listRedemptions(eventId: string): Promise<Redemption[]> {
    return (await this.db.all("SELECT * FROM redemptions WHERE event_id = ? ORDER BY scanned_at", [eventId])).map(rowToRedemption);
  }

  async listRedemptionsForPass(passId: string): Promise<Redemption[]> {
    return (await this.db.all("SELECT * FROM redemptions WHERE pass_id = ? ORDER BY scanned_at", [passId])).map(rowToRedemption);
  }

  async markRedemption(id: string, mark: SyncMark): Promise<Redemption> {
    await this.update("redemptions", id, syncColumns(mark));
    const row = await this.db.one("SELECT * FROM redemptions WHERE id = ?", [id]);
    if (!row) throw new Error(`No existe el canje ${id}`);
    return rowToRedemption(row);
  }

  async countRedeemed(benefitId: string): Promise<number> {
    const row = await this.db.one("SELECT COUNT(DISTINCT pass_id) AS n FROM redemptions WHERE benefit_id = ? AND duplicate = FALSE", [benefitId]);
    return num(row?.n ?? 0);
  }

  // Cuentas de desarrollo

  async getDevAccount(personId: string): Promise<DevAccount | null> {
    const row = await this.db.one("SELECT * FROM dev_accounts WHERE person_id = ?", [personId]);
    if (!row) return null;
    return {
      personId: str(row.person_id),
      publicKey: str(row.public_key),
      // En Postgres va cifrada (RUMBO_DATA_KEY); acá vuelve en claro solo para firmar.
      secretKey: this.db.secrets.openText(row.secret_key, devSecretContext(str(row.person_id))),
      funded: bool(row.funded),
      createdAt: str(row.created_at),
    };
  }

  async saveDevAccount(input: Omit<DevAccount, "createdAt">): Promise<DevAccount> {
    // Dos pedidos a la vez de la misma persona: vale la cuenta que se guardó primero, y las dos la usan.
    await this.db.run("INSERT INTO dev_accounts (person_id, public_key, secret_key, funded, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (person_id) DO NOTHING", [
      input.personId,
      input.publicKey,
      this.db.secrets.sealText(input.secretKey, devSecretContext(input.personId)),
      input.funded,
      now(),
    ]);
    return (await this.getDevAccount(input.personId))!;
  }

  async markDevAccountFunded(personId: string): Promise<void> {
    await this.db.run("UPDATE dev_accounts SET funded = TRUE WHERE person_id = ?", [personId]);
  }

  // Cuentas propias

  async getWalletLink(personId: string): Promise<WalletLink | null> {
    const row = await this.db.one("SELECT * FROM wallet_links WHERE person_id = ?", [personId]);
    return row ? rowToWalletLink(row) : null;
  }

  async getWalletLinkByAccount(publicKey: string): Promise<WalletLink | null> {
    const row = await this.db.one("SELECT * FROM wallet_links WHERE public_key = ?", [publicKey]);
    return row ? rowToWalletLink(row) : null;
  }

  async linkWallet(input: { personId: string; provider: WalletProvider; publicKey: string }): Promise<boolean> {
    // Cualquiera de las dos claves (la persona o la cuenta) que ya exista deja todo como estaba.
    const changed = await this.db.run("INSERT INTO wallet_links (person_id, provider, public_key, linked_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", [
      input.personId,
      input.provider,
      input.publicKey,
      now(),
    ]);
    return changed === 1;
  }

  async moveWalletLink(input: { personId: string; provider: WalletProvider; publicKey: string }): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.run("DELETE FROM wallet_links WHERE person_id = ? OR public_key = ?", [input.personId, input.publicKey]);
      const inserted = await tx.run("INSERT INTO wallet_links (person_id, provider, public_key, linked_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", [
        input.personId,
        input.provider,
        input.publicKey,
        now(),
      ]);
      return inserted === 1;
    });
  }

  async createWalletChallenge(input: { id: string; publicKey: string; message: string; expiresAt: string }): Promise<WalletChallenge> {
    const at = now();
    // Los vencidos hace más de un día ya no sirven para nada.
    await this.db.run("DELETE FROM wallet_challenges WHERE expires_at < ?", [new Date(Date.now() - 24 * 3600_000).toISOString()]);
    await this.db.run("INSERT INTO wallet_challenges (id, public_key, message, created_at, expires_at) VALUES (?, ?, ?, ?, ?)", [
      input.id,
      input.publicKey,
      input.message,
      at,
      input.expiresAt,
    ]);
    return { ...input, createdAt: at, usedAt: null };
  }

  async useWalletChallenge(id: string, publicKey: string, at: string = now()): Promise<WalletChallenge | null> {
    // Una sola sentencia: dos pedidos a la vez con el mismo desafío, y solo uno lo usa.
    const row = await this.db.one(
      "UPDATE wallet_challenges SET used_at = ? WHERE id = ? AND public_key = ? AND used_at IS NULL AND expires_at > ? RETURNING *",
      [at, id, publicKey, at],
    );
    if (!row) return null;
    return {
      id: str(row.id),
      publicKey: str(row.public_key),
      message: str(row.message),
      createdAt: str(row.created_at),
      expiresAt: str(row.expires_at),
      usedAt: strOrNull(row.used_at),
    };
  }

  async createWalletAuthRequest(input: Omit<WalletAuthRequest, "createdAt" | "usedAt">): Promise<WalletAuthRequest> {
    const at = now();
    await this.db.run(
      "INSERT INTO wallet_auth_requests (id, pass_id, public_key, contract_id, fn, entry_xdr, valid_until_ledger, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [input.id, input.passId, input.publicKey, input.contractId, input.fn, input.entryXdr, input.validUntilLedger, at, input.expiresAt],
    );
    return { ...input, createdAt: at, usedAt: null };
  }

  async useWalletAuthRequest(id: string, at: string = now()): Promise<WalletAuthRequest | null> {
    const row = await this.db.one("UPDATE wallet_auth_requests SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ? RETURNING *", [at, id, at]);
    if (!row) return null;
    return {
      id: str(row.id),
      passId: str(row.pass_id),
      publicKey: str(row.public_key),
      contractId: str(row.contract_id),
      fn: str(row.fn) === "buy" ? "buy" : "register",
      entryXdr: str(row.entry_xdr),
      validUntilLedger: num(row.valid_until_ledger),
      createdAt: str(row.created_at),
      expiresAt: str(row.expires_at),
      usedAt: strOrNull(row.used_at),
    };
  }

  // Cuentas de organizador

  async getOrganizerById(id: string): Promise<Organizer | null> {
    const row = await this.db.one("SELECT * FROM organizers WHERE id = ?", [id]);
    return row ? rowToOrganizer(row) : null;
  }

  async getOrganizerByAccount(publicKey: string): Promise<Organizer | null> {
    const row = await this.db.one("SELECT * FROM organizers WHERE public_key = ?", [publicKey]);
    return row ? rowToOrganizer(row) : null;
  }

  async upsertOrganizer(input: { publicKey: string; provider: WalletProvider; name?: string }): Promise<Organizer> {
    const at = now();
    const name = (input.name ?? "").trim().slice(0, 80);
    // Una sola sentencia: dos pedidos a la vez con la misma cuenta no crean dos organizadores. Un nombre vacío no
    // pisa el que ya había: Pollar lo tiene solo en memoria y no siempre lo manda.
    await this.db.run(
      `INSERT INTO organizers (id, public_key, provider, name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (public_key) DO UPDATE SET last_login_at = excluded.last_login_at,
         name = CASE WHEN excluded.name = '' THEN organizers.name ELSE excluded.name END`,
      [randomUUID(), input.publicKey, input.provider, name, at, at],
    );
    return (await this.getOrganizerByAccount(input.publicKey))!;
  }

  async createOrganizerSession(input: { id: string; organizerId: string; expiresAt: string }): Promise<OrganizerSession> {
    const at = now();
    // Las sesiones vencidas hace más de un día ya no abren nada.
    await this.db.run("DELETE FROM organizer_sessions WHERE expires_at < ?", [new Date(Date.now() - 24 * 3600_000).toISOString()]);
    await this.db.run("INSERT INTO organizer_sessions (id, organizer_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)", [
      input.id,
      input.organizerId,
      at,
      input.expiresAt,
      at,
    ]);
    return { ...input, createdAt: at, lastSeenAt: at };
  }

  async getOrganizerSession(id: string): Promise<OrganizerSession | null> {
    const row = await this.db.one("SELECT * FROM organizer_sessions WHERE id = ?", [id]);
    return row ? rowToOrganizerSession(row) : null;
  }

  async touchOrganizerSession(id: string, at: string): Promise<void> {
    await this.db.run("UPDATE organizer_sessions SET last_seen_at = ? WHERE id = ?", [at, id]);
  }

  async deleteOrganizerSession(id: string): Promise<void> {
    await this.db.run("DELETE FROM organizer_sessions WHERE id = ?", [id]);
  }

  async listEventsByOrganizer(organizerId: string): Promise<EventRecord[]> {
    return (await this.db.all("SELECT * FROM events WHERE organizer_id = ? ORDER BY created_at DESC", [organizerId])).map(rowToEvent);
  }

  async countEventsByOrganizerSince(organizerId: string, since: string): Promise<number> {
    const row = await this.db.one("SELECT COUNT(*) AS n FROM events WHERE organizer_id = ? AND created_at >= ?", [organizerId, since]);
    return num(row?.n ?? 0);
  }

  async listAccountEventTimesSince(since: string): Promise<string[]> {
    const rows = await this.db.all("SELECT created_at FROM events WHERE organizer_id IS NOT NULL AND created_at >= ? ORDER BY created_at", [since]);
    return rows.map((row) => str(row.created_at));
  }

  // Equipos

  async createTeam(eventId: string, name: string): Promise<{ team: Team; created: boolean }> {
    const clean = name.trim();
    const find = () => this.db.one("SELECT * FROM teams WHERE event_id = ? AND lower(name) = lower(?)", [eventId, clean]);
    const existing = await find();
    if (existing) return { team: rowToTeam(existing), created: false };
    const inserted = await this.db.one("INSERT INTO teams (id, event_id, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING *", [randomUUID(), eventId, clean, now()]);
    if (inserted) return { team: rowToTeam(inserted), created: true };
    // Otro integrante creó el mismo equipo al mismo tiempo: es el mismo.
    return { team: rowToTeam((await find())!), created: false };
  }

  async getTeam(id: string): Promise<Team | null> {
    const row = await this.db.one("SELECT * FROM teams WHERE id = ?", [id]);
    return row ? rowToTeam(row) : null;
  }

  async listTeams(eventId: string): Promise<Team[]> {
    return (await this.db.all("SELECT * FROM teams WHERE event_id = ? ORDER BY created_at", [eventId])).map(rowToTeam);
  }

  async setPassTeam(passId: string, teamId: string): Promise<void> {
    await this.db.run("INSERT INTO pass_teams (pass_id, team_id) VALUES (?, ?) ON CONFLICT (pass_id) DO UPDATE SET team_id = excluded.team_id", [passId, teamId]);
  }

  // Conservamos la relación histórica sin contar las bajas, también durante el despliegue previo a la migración 026.
  private async activeTeamFilter(): Promise<string> {
    return await this.supportsRevocation() ? " AND p.revoked_at IS NULL" : "";
  }

  async getPassTeam(passId: string): Promise<Team | null> {
    const row = await this.db.one(`SELECT t.* FROM teams t JOIN pass_teams pt ON pt.team_id = t.id JOIN passes p ON p.id = pt.pass_id WHERE pt.pass_id = ?${await this.activeTeamFilter()}`, [passId]);
    return row ? rowToTeam(row) : null;
  }

  async listTeamPasses(teamId: string): Promise<Pass[]> {
    return (await this.db.all(`SELECT p.* FROM passes p JOIN pass_teams pt ON pt.pass_id = p.id WHERE pt.team_id = ?${await this.activeTeamFilter()} ORDER BY p.created_at`, [teamId])).map(rowToPass);
  }

  async listPassTeams(eventId: string): Promise<Array<{ passId: string; team: Team }>> {
    const rows = await this.db.all(`SELECT pt.pass_id, t.* FROM pass_teams pt JOIN teams t ON t.id = pt.team_id JOIN passes p ON p.id = pt.pass_id WHERE t.event_id = ?${await this.activeTeamFilter()}`, [eventId]);
    return rows.map((row) => ({ passId: str(row.pass_id), team: rowToTeam(row) }));
  }

  async removePassTeam(passId: string): Promise<void> {
    await this.db.run("DELETE FROM pass_teams WHERE pass_id = ?", [passId]);
  }

  async deleteTeam(teamId: string): Promise<void> {
    await this.db.run("DELETE FROM pass_teams WHERE team_id = ?", [teamId]);
    await this.db.run("DELETE FROM teams WHERE id = ?", [teamId]);
  }

  async renameTeam(teamId: string, name: string): Promise<Team | null> {
    const row = await this.db.one("UPDATE teams SET name = ? WHERE id = ? RETURNING *", [name.trim(), teamId]);
    return row ? rowToTeam(row) : null;
  }

  // Importaciones de lista

  async createImportRun(input: { eventId: string; source: string; summary: Record<string, unknown> }): Promise<ImportRun> {
    const id = randomUUID();
    await this.db.run(`INSERT INTO import_runs (id, event_id, source, summary, created_at) VALUES (?, ?, ?, ${jsonParam(this.db)}, ?)`, [
      id,
      input.eventId,
      input.source,
      JSON.stringify(input.summary),
      now(),
    ]);
    return (await this.getImportRun(id))!;
  }

  async getImportRun(id: string): Promise<ImportRun | null> {
    const row = await this.db.one("SELECT * FROM import_runs WHERE id = ?", [id]);
    return row ? rowToImportRun(row) : null;
  }

  async updateImportRun(id: string, summary: Record<string, unknown>): Promise<ImportRun> {
    await this.db.run(`UPDATE import_runs SET summary = ${jsonParam(this.db)} WHERE id = ?`, [JSON.stringify(summary), id]);
    const run = await this.getImportRun(id);
    if (!run) throw new Error(`No existe la importación ${id}`);
    return run;
  }

  // Lo que se hizo en cada evento

  async recordEventAction(input: NewEventAction): Promise<void> {
    await this.db.run("INSERT INTO event_actions (event_id, action, via, organizer_id, created_at) VALUES (?, ?, ?, ?, ?)", [
      input.eventId,
      input.action,
      input.via,
      input.via === "organizer" ? input.organizerId : null,
      now(),
    ]);
  }

  async listEventActions(eventId: string, limit = 50): Promise<EventAction[]> {
    const rows = await this.db.all(
      "SELECT a.*, o.public_key AS organizer_public_key FROM event_actions a LEFT JOIN organizers o ON o.id = a.organizer_id WHERE a.event_id = ? ORDER BY a.id DESC LIMIT ?",
      [eventId, limit],
    );
    return rows.map(rowToEventAction);
  }

  async listPassesByImportRun(runId: string): Promise<Pass[]> {
    return (await this.db.all("SELECT * FROM passes WHERE import_run_id = ? ORDER BY created_at, id", [runId])).map(rowToPass);
  }

  // El informe

  async getEventStats(eventId: string): Promise<EventStats> {
    const totals = (await this.db.one(
      `SELECT COUNT(*) AS passes,
              SUM(CASE WHEN status IN ('active', 'checked_in') THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) AS checked_in
       FROM passes WHERE event_id = ?`,
      [eventId],
    ))!;
    const byTicketType = (
      await this.db.all(
        `SELECT tt.id AS ticket_type_id, tt.name, COUNT(p.id) AS passes
         FROM ticket_types tt LEFT JOIN passes p ON p.ticket_type_id = tt.id
         WHERE tt.event_id = ? GROUP BY tt.id ORDER BY tt.sort_order`,
        [eventId],
      )
    ).map((r) => ({ ticketTypeId: str(r.ticket_type_id), name: str(r.name), passes: num(r.passes) }));
    const byBenefit = (
      await this.db.all(
        `SELECT b.id AS benefit_id, b.name,
                (SELECT COUNT(*) FROM pass_benefits pb WHERE pb.benefit_id = b.id) AS granted,
                (SELECT COUNT(*) FROM redemptions r WHERE r.benefit_id = b.id AND r.duplicate = FALSE) AS redeemed,
                (SELECT COUNT(*) FROM redemptions r WHERE r.benefit_id = b.id AND r.duplicate = TRUE) AS duplicates
         FROM benefits b WHERE b.event_id = ? ORDER BY b.sort_order, b.name`,
        [eventId],
      )
    ).map((r) => ({ benefitId: str(r.benefit_id), name: str(r.name), granted: num(r.granted), redeemed: num(r.redeemed), duplicates: num(r.duplicates) }));
    const pending = (await this.db.one(
      `SELECT (SELECT COUNT(*) FROM checkins WHERE event_id = ? AND synced = FALSE AND duplicate = FALSE)
            + (SELECT COUNT(*) FROM redemptions WHERE event_id = ? AND synced = FALSE AND duplicate = FALSE) AS pending`,
      [eventId, eventId],
    ))!;
    return {
      passes: num(totals.passes ?? 0),
      active: num(totals.active ?? 0),
      checkedIn: num(totals.checked_in ?? 0),
      byTicketType,
      byBenefit,
      pendingSync: num(pending.pending ?? 0),
    };
  }
}

function syncColumns(mark: SyncMark): Record<string, SqlValue> {
  const columns: Record<string, SqlValue> = {};
  if (mark.synced !== undefined) columns.synced = mark.synced;
  if (mark.duplicate !== undefined) columns.duplicate = mark.duplicate;
  if (mark.txHash !== undefined) columns.tx_hash = mark.txHash;
  if (mark.txSentAt !== undefined) columns.tx_sent_at = mark.txSentAt;
  if (mark.error !== undefined) columns.error = mark.error;
  return columns;
}

/** Una base SQLite propia en `file` (o ":memory:"), con sus migraciones aplicadas al abrirse. La usan las pruebas de las migraciones. */
export class SqliteRepo extends SqlRepo {
  constructor(file: string) {
    super(openSqlite(file, plainSecrets));
  }
}

// ---------- La instancia ----------

declare global {
  // Sobrevive a las recargas en caliente de next dev: un solo repo por proceso, sobre la base del proceso.
  var __rumboRepo: Repo | undefined;
}

/** El repo de la base que pide RUMBO_REPO (src/server/base): SQLite, Postgres o PGlite. */
export function getRepo(): Repo {
  if (globalThis.__rumboRepo) return globalThis.__rumboRepo;
  const repo = new SqlRepo(getDb());
  globalThis.__rumboRepo = repo;
  return repo;
}
