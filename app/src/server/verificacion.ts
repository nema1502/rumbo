// La verificación pública de la asistencia: lo que muestra /v/<pase>?c=<código> y lo que lleva el QR
// del certificado (scripts/certificados.mjs). Dice si esa persona entró al evento, cuándo, y con qué
// transacción quedó en Stellar. El código es un HMAC del pase con la raíz secreta del evento (la misma de
// src/server/qr-keys.ts, con otro dominio que la semilla de cada credencial): con el enlace del certificado
// no se puede armar una credencial, y sin el código no se puede recorrer los ids de pase para sacar nombres
// (un id solo tiene cuarenta bits).
import { createHmac } from "node:crypto";
import type { CredentialKind } from "../lib/credential-kinds.ts";
import { earliestIso } from "../lib/fecha-iso.ts";
import { base32Encode, constantTimeEqual, isValidPassId } from "../lib/qr-codec.ts";
import { archivedReceipt, type ArchivedReceipt } from "./evidencia.ts";
import { baseUrl } from "./env.ts";
import { getEventQrKeys } from "./qr-keys.ts";
import { explorerUrl, reportNetwork, type ReportNetwork } from "./explorador.ts";
import { getDb } from "./base/index.ts";
import { getRepo, SqlRepo, type EventRecord, type Pass, type Repo } from "./repo.ts";
import { retentionInstalled } from "./retencion/schema.ts";

/** Lo que separa la firma del certificado de la firma del QR de la credencial. */
const CERTIFICATE_DOMAIN = "rumbo:certificado:";
const CODE_RE = /^[A-Z2-7]{16}$/;
/** Diez bytes del HMAC: dieciséis letras en base32, ochenta bits. */
const CODE_BYTES = 10;

/** El código de verificación de un certificado: dieciséis letras y números. `root` es la raíz secreta del evento. */
export function certificateCode(passId: string, root: Uint8Array): string {
  const mac = createHmac("sha256", root).update(`${CERTIFICATE_DOMAIN}${passId}`, "utf8").digest();
  return base32Encode(new Uint8Array(mac.subarray(0, CODE_BYTES)));
}

/** La dirección pública de verificación de un certificado. */
export function verificationUrl(passId: string, code: string, base: string = baseUrl()): string {
  return `${base.replace(/\/+$/, "")}/v/${encodeURIComponent(passId)}?c=${encodeURIComponent(code)}`;
}

/** Solo para la credencial ya autenticada. La verificación exige que la base confirme la entrada. */
export async function certificateHref(pass: Pass): Promise<string | null> {
  if (pass.status !== "checked_in" || pass.revokedAt) return null;
  const code = certificateCode(pass.id, (await getEventQrKeys(pass.eventId)).credentialRoot);
  return `${verificationUrl(pass.id, code, "")}&certificado=1`;
}

export type AttendanceVerification =
  | { found: false }
  | {
      found: true;
      event: Pick<EventRecord, "name" | "startsAt" | "endsAt" | "timezone" | "place" | "venue" | "organizerName">;
      /** El nombre que va en el certificado. */
      name: string;
      role: CredentialKind;
      checkedIn: boolean;
      checkedInAt: string | null;
      /** El enlace a la transacción de entrada en stellar.expert, si ya llegó al contrato. */
      txUrl: string | null;
      archivedReceipt: ArchivedReceipt | null;
      network: ReportNetwork;
    };

/** El permiso de la comunidad no se extiende al certificado. Consultar después de leer la persona. */
async function erasedNames(repo: Repo, eventId: string, passId?: string): Promise<Map<string, string>> {
  const db = repo instanceof SqlRepo ? repo.db : getDb();
  const names = new Map<string, string>();
  if (!(await retentionInstalled(db))) return names;
  const rows = await db.all(
    `SELECT r.pass_id, CASE WHEN r.keep_name THEN r.certificate_name END AS name
     FROM retention_pass r JOIN passes p ON p.id = r.pass_id
     WHERE r.erased_at IS NOT NULL AND p.event_id = ?${passId ? " AND r.pass_id = ?" : ""}`,
    passId ? [eventId, passId] : [eventId],
  );
  for (const row of rows) names.set(String(row.pass_id), String(row.name ?? ""));
  return names;
}

interface FirstEntry {
  at: string | null;
  txHash: string | null;
}

/**
 * La primera entrada válida de un pase (las dobles no cuentan) y su transacción, si llegó al contrato. La hora que
 * se muestra es la menor entre la de la lectura (la puso el escáner) y la de llegada al servidor (la puso el
 * servidor): un escáner con el reloj adelantado no corre la constancia hacia adelante.
 */
async function firstEntry(passId: string, fallbackAt: string | null, repo: Repo): Promise<FirstEntry> {
  const checkIns = (await repo.listCheckInsForPass(passId)).filter((c) => !c.duplicate).sort((a, b) => a.scannedAt.localeCompare(b.scannedAt));
  const first = checkIns[0];
  const synced = checkIns.find((c) => c.synced && c.txHash);
  return { at: first ? earliestIso(first.scannedAt, first.receivedAt) : fallbackAt, txHash: synced?.txHash ?? null };
}

/**
 * Lo que la página de verificación puede decir de un pase. Sin el código correcto responde igual que
 * si el pase no existiera: la página no cuenta qué ids existen.
 */
export async function verifyAttendance(passId: string, code: string | null | undefined, repo: Repo = getRepo()): Promise<AttendanceVerification> {
  const id = passId.trim().toUpperCase();
  const given = (code ?? "").trim().toUpperCase();
  if (!isValidPassId(id) || !CODE_RE.test(given)) return { found: false };
  const view = await repo.getPassView(id);
  if (!view || view.pass.revokedAt) return { found: false };
  const expected = certificateCode(id, (await getEventQrKeys(view.event.id)).credentialRoot);
  if (!constantTimeEqual(expected, given)) return { found: false };

  const network = reportNetwork();
  const checkedIn = view.pass.status === "checked_in";
  const entry = checkedIn ? await firstEntry(id, view.pass.checkedInAt, repo) : { at: null, txHash: null };
  const archived = entry.txHash ? await archivedReceipt(view.event.id, entry.txHash) : null;
  const { name, startsAt, endsAt, timezone, place, venue, organizerName } = view.event;
  return {
    found: true,
    event: { name, startsAt, endsAt, timezone, place, venue, organizerName },
    name: (await erasedNames(repo, view.event.id, id)).get(id) ?? view.person.name,
    role: view.ticketType.credentialKind,
    checkedIn,
    checkedInAt: entry.at,
    archivedReceipt: archived,
    txUrl: entry.txHash && !archived ? explorerUrl(network, "tx", entry.txHash) : null,
    network,
  };
}

/** Una persona que entró, para su certificado: el nombre va en el PDF y en la página de verificación, nunca en la cadena. */
export interface CertificateAttendee {
  passId: string;
  code: string;
  name: string;
  checkedInAt: string | null;
  /** Solo para el índice privado de entrega. */
  email: string;
  role: CredentialKind;
}

/** Quienes entraron al evento, con el código de verificación de cada certificado. */
export async function listCertificateAttendees(event: EventRecord, repo: Repo = getRepo()): Promise<CertificateAttendee[]> {
  const key = (await getEventQrKeys(event.id)).credentialRoot;
  const passes = (await repo.listPasses(event.id)).filter((p) => p.status === "checked_in" && !p.revokedAt);
  const roles = new Map((await repo.listTicketTypes(event.id)).map((ticket) => [ticket.id, ticket.credentialKind]));
  const out: CertificateAttendee[] = [];
  for (const pass of passes) {
    const person = await repo.getPersonById(pass.personId);
    if (!person) continue;
    const entry = await firstEntry(pass.id, pass.checkedInAt, repo);
    out.push({ passId: pass.id, code: certificateCode(pass.id, key), name: person.name, email: person.email, checkedInAt: entry.at, role: roles.get(pass.ticketTypeId) ?? "attendee" });
  }
  const erased = await erasedNames(repo, event.id);
  for (const attendee of out) {
    const name = erased.get(attendee.passId);
    if (name === undefined) continue;
    attendee.name = name;
    attendee.email = "";
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "es"));
}
