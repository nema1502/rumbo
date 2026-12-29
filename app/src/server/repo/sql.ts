// SqlRepo: cada pedido de la interfaz (interfaz.ts) con sus sentencias, las mismas para SQLite y para Postgres. Es una sola
// clase, larga y en el orden de la interfaz: lo que va junto en una transacción usa pedidos de varios temas a la vez.
import { randomUUID } from "node:crypto";
import { muestra } from "../../i18n/muestra.ts";
import { CREDENTIAL_KINDS, isPublicKind } from "../../lib/credential-kinds.ts";
import { isRealIsoDate } from "../../lib/fecha-iso.ts";
import { plainSecrets } from "../base/cifrado.ts";
import { jsonParam, type Db, type Row, type SqlValue } from "../base/index.ts";
import { openSqlite } from "../base/sqlite.ts";
import { newPassId } from "../qr.ts";
import { repetidosEnLista } from "../retencion/listas.ts";
import { retentionInstalled } from "../retencion/schema.ts";
import { emailKey, normalizeEmail } from "./correos.ts";
import { ClientIdTaken, InvalidScannedAt, RevokedPass } from "./errores.ts";
import {
  bool,
  issueCutoff,
  num,
  numOrNull,
  rowToBenefit,
  rowToCheckIn,
  rowToEvent,
  rowToEventAction,
  rowToImportRun,
  rowToOrganizer,
  rowToOrganizerSession,
  rowToPass,
  rowToPerson,
  rowToRedemption,
  rowToReservation,
  rowToTeam,
  rowToTicketType,
  rowToWalletLink,
  str,
  strOrNull,
} from "./filas.ts";
import type { Repo } from "./interfaz.ts";
import type {
  Benefit,
  BenefitPatch,
  CheckIn,
  DevAccount,
  EventAction,
  EventActionKind,
  EventPatch,
  EventRecord,
  EventStats,
  GrantSource,
  ImportRun,
  IssueReservation,
  NewBenefit,
  NewCheckIn,
  NewEvent,
  NewEventAction,
  NewPass,
  NewRedemption,
  NewTicketType,
  Organizer,
  OrganizerSession,
  Pass,
  PassBenefit,
  PassPatch,
  PassView,
  Person,
  PollarNotice,
  RecordedRedemption,
  Redemption,
  RedemptionAdmission,
  SampleProof,
  SyncMark,
  Team,
  TicketType,
  TicketTypeBenefit,
  TicketTypePatch,
  WalletAuthRequest,
  WalletChallenge,
  WalletLink,
  WalletProvider,
} from "./tipos.ts";

const now = () => new Date().toISOString();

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

/**
 * La hora de una lectura como se va a guardar: la que vino, si existe; la de ahora, si no vino. Una que no existe
 * (ver InvalidScannedAt) no se guarda por ningún camino.
 */
export function checkedScannedAt(value: string | undefined): string {
  if (value === undefined) return now();
  if (!isRealIsoDate(value)) throw new InvalidScannedAt(value);
  return value;
}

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

const erased = "substr(email, 1, 7) = 'erased:' AND email NOT LIKE '%@%'";

/** El contexto con el que se cifra la llave de una cuenta de prueba: solo se descifra en la fila de esa persona. */
const devSecretContext = (personId: string) => `dev_accounts.secret_key:${personId}`;

/** De a cuántos valores va una consulta con IN (...): lejos del tope de parámetros de los dos motores. */
const IN_CHUNK = 500;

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
      if (name && !existing.name.trim()) await this.setPersonName(existing.id, name);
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
    if (name.trim()) await this.db.run(`UPDATE persons SET name = ? WHERE id = ? AND NOT (${erased})`, [name.trim(), id]);
  }

  // Pases

  async createPass(input: NewPass): Promise<Pass> {
    const status = input.status ?? "pending";
    const at = now();
    // Una sola sentencia por pase (una importación crea cientos). Si el id de ocho letras choca con uno que ya
    // existe (40 bits de azar: casi nunca), el ON CONFLICT (id) no inserta nada y se prueba con otro; chocar en
    // (event_id, person_id) sigue siendo el error de siempre, que quien llama sabe tratar.
    // FOR SHARE espera al borrado antes de leer el correo. Si no existe la persona, decide la FK como siempre.
    const lock = this.db.dialect === "postgres" ? " FOR SHARE" : "";
    for (;;) {
      const inserted = await this.db.one(
        `INSERT INTO passes (id, event_id, person_id, ticket_type_id, account, status, created_at, activated_at, diet, import_run_id)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT COALESCE((SELECT ${erased} FROM persons WHERE id = ?${lock}), FALSE)
         ON CONFLICT (id) DO NOTHING RETURNING *`,
        [newPassId(), input.eventId, input.personId, input.ticketTypeId, input.account ?? null, status, at, status === "pending" ? null : at, input.diet ?? null, input.importRunId ?? null, input.personId],
      );
      if (inserted) return rowToPass(inserted);
      if (await this.db.one(`SELECT 1 FROM persons WHERE id = ? AND ${erased}`, [input.personId])) throw new Error("La persona ya fue borrada");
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
      person: rowToPerson({ id: row.person_id, name: row.person_name, email: row.person_email, created_at: row.person_created_at }),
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
    if ((patch.diet != null || patch.contactConsent) && (await retentionInstalled(this.db))) {
      await this.db.transaction(async (tx) => {
        // Primero tomar el mismo turno que borrarPase; después leer las marcas ya confirmadas.
        await lockPassForScan(tx, id);
        const retained = await tx.one("SELECT diet_at, erased_at FROM retention_pass WHERE pass_id = ?", [id]);
        if (retained?.diet_at != null) delete columns.diet;
        if (retained?.erased_at != null && patch.contactConsent) {
          delete columns.contact_consent;
          delete columns.contact_consent_at;
        }
        await new SqlRepo(tx).update("passes", id, columns);
      });
    } else {
      await this.update("passes", id, columns);
    }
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

  async devAccountOwner(publicKey: string): Promise<string | null> {
    const row = await this.db.one("SELECT person_id FROM dev_accounts WHERE public_key = ?", [publicKey]);
    return row ? str(row.person_id) : null;
  }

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

  async isErasedPerson(personId: string): Promise<boolean> {
    return !!(await this.db.one(`SELECT 1 FROM persons WHERE id = ? AND ${erased} AND email_key IS NULL AND name = ''`, [personId]));
  }

  async reclaimErasedWallet(link: WalletLink, personId: string): Promise<boolean> {
    // Mover solo el vínculo observado, nunca los pases ni una cuenta del destino.
    // Si la nueva liga choca, deshacer también la separación de la anterior.
    const conflict = new Error("Otra inscripción ligó la cuenta");
    try {
      return await this.db.transaction(async (tx) => {
        const repo = new SqlRepo(tx);
        if (!(await repo.isErasedPerson(link.personId))) return false;
        const lock = tx.dialect === "postgres" ? " FOR SHARE" : "";
        if (!(await tx.one(`SELECT 1 FROM persons WHERE id = ? AND NOT (${erased})${lock}`, [personId]))) return false;
        const removed = await tx.run("DELETE FROM wallet_links WHERE person_id = ? AND public_key = ?", [link.personId, link.publicKey]);
        if (!removed) return false;
        if (!(await repo.linkWallet({ personId, publicKey: link.publicKey, provider: link.provider }))) throw conflict;
        return true;
      });
    } catch (error) {
      if (error === conflict) return false;
      throw error;
    }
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

  async withImportLock<T>(eventId: string, prepare: (repo: Repo) => Promise<T>): Promise<T> {
    return this.db.transaction(async tx => {
      // Mismo orden que procesarEvento: primero el evento, antes de leer personas o marcas.
      // En SQLite BEGIN IMMEDIATE ya excluye a los demás escritores.
      if (tx.dialect === "postgres") await tx.one("SELECT id FROM events WHERE id = ? FOR UPDATE", [eventId]);
      return prepare(new SqlRepo(tx));
    });
  }

  listImportDuplicates(eventId: string, emails: readonly string[]): Promise<Set<string>> {
    return repetidosEnLista(this.db, eventId, emails);
  }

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

  async hasEventAction(eventId: string, action: EventActionKind): Promise<boolean> {
    return (await this.db.one("SELECT 1 AS yes FROM event_actions WHERE event_id = ? AND action = ? LIMIT 1", [eventId, action])) !== null;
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
