// La sesión del escáner: lo que recibe un celular al abrir su puesto con el código, para seguir sincronizando,
// buscando y agregando sin volver a mandar el código en cada pedido. Es una ficha firmada por el servidor (HMAC
// con una clave derivada de la raíz secreta del evento, que nunca sale del servidor) que dice el evento, el código
// del puesto, el id del celular y hasta cuándo vale (treinta y seis horas). Con ella, los pedidos del escáner no
// pasan por el freno de códigos equivocados (src/server/limites.ts): ese freno es solo para abrir el puesto. Así un
// celular con un código muerto, o alguien probando códigos desde el mismo wifi, no deja sin sincronizar a los
// voluntarios de al lado. La ficha va atada al código: si quien organiza lo cambia, la ficha deja de valer.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { EventQrKeys } from "./qr.ts";
import { getDb } from "./base/index.ts";
import { findEventQrKeys, getEventQrKeys } from "./qr-keys.ts";

/** Lo que dura la sesión desde que se abre el puesto. Pasado eso, el escáner vuelve a pedir el código. */
export const SCAN_SESSION_TTL_MS = 36 * 60 * 60 * 1000;

export interface ScanSessionClaims {
  eventId: string;
  /** El código del puesto con que se abrió, normalizado (doce letras). */
  code: string;
  /** El id del celular que abrió el puesto (lo elige el escáner; vacío si no lo dijo). */
  scannerId: string;
  /** Hasta cuándo vale, en milisegundos desde 1970. */
  expiresAt: number;
}

/** Lo que separa esta firma de las demás que salen de la raíz del evento (las semillas de las credenciales, el código del certificado). */
const DOMAIN = "rumbo:sesion-escaner:v1";

interface Wire {
  v: 1;
  e: string;
  c: string;
  s: string;
  x: number;
}

/** La clave con que se firman las fichas de un evento, derivada de su raíz secreta. */
const signingKey = (keys: EventQrKeys): Buffer => createHmac("sha256", keys.credentialRoot).update(DOMAIN, "utf8").digest();

const sign = (key: Buffer, payload: string): string => createHmac("sha256", key).update(payload, "utf8").digest("base64url");

/** Emite la ficha de un puesto abierto. El evento existe (lo resolvió el código), así que si todavía no tiene llaves se le crean. */
export async function issueScanSession(claims: Omit<ScanSessionClaims, "expiresAt">, now: number = Date.now()): Promise<{ token: string; expiresAt: string }> {
  const expiresAt = now + SCAN_SESSION_TTL_MS;
  const wire: Wire = { v: 1, e: claims.eventId, c: claims.code, s: claims.scannerId.slice(0, 64), x: expiresAt };
  const payload = Buffer.from(JSON.stringify(wire), "utf8").toString("base64url");
  return { token: `${payload}.${sign(signingKey(await getEventQrKeys(claims.eventId)), payload)}`, expiresAt: new Date(expiresAt).toISOString() };
}

/**
 * Lee la ficha: lo que dice, si la firmó este servidor para ese evento y todavía no venció. Si no, null. El id de
 * evento que trae lo escribió quien la manda: las llaves se buscan sin crearlas, así una ficha inventada de un
 * evento que no existe no genera un par de llaves por pedido ni choca con la base (daba 500); solo cuesta una lectura,
 * y una vencida ni eso.
 */
export async function readScanSession(token: string, now: number = Date.now()): Promise<ScanSessionClaims | null> {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || token.length > 1024) return null;
  let wire: Wire;
  try {
    wire = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Wire;
  } catch {
    return null;
  }
  if (!wire || typeof wire !== "object" || wire.v !== 1 || typeof wire.e !== "string" || typeof wire.c !== "string" || typeof wire.s !== "string" || typeof wire.x !== "number") return null;
  if (!/^[0-9a-f-]{36}$/.test(wire.e)) return null;
  if (!Number.isFinite(wire.x) || wire.x <= now) return null;
  const keys = await findEventQrKeys(wire.e);
  if (!keys) return null;
  const expected = Buffer.from(sign(signingKey(keys), payload), "utf8");
  const given = Buffer.from(signature, "utf8");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { eventId: wire.e, code: wire.c, scannerId: wire.s, expiresAt: wire.x };
}

/**
 * Una huella corta del código del puesto, para contar por puesto sin guardar el código entero. Es la misma venga el
 * pedido con la ficha (que lleva el código adentro) o con el código: pedir una ficha nueva no renueva ningún cupo.
 */
export function sessionFingerprint(secret: string): string {
  return createHmac("sha256", "rumbo:huella-de-sesion").update(secret, "utf8").digest("base64url").slice(0, 16);
}

// ---------- Quién está en cada puesto ----------

// La ficha firmada no vive en ningún lado: si quien organiza saca a un celular del puesto, hay que tenerlo anotado en
// la base (migrations/028-sesiones-escaneres.sql) para que su ficha, que vale hasta treinta y seis horas, deje de servir sin
// cambiar el código a todo el puesto. Cada fila es un celular en un puesto: la primera y la última vez que habló con
// el servidor, y la hora en que lo sacaron (revoked_at). Volver a abrir el puesto con el código lo vuelve a dejar
// entrar (el upsert de reabrir borra la baja); su ficha, en cambio, contesta 401, así que el celular sabe que le
// sacaron en el momento y borra la foto del evento que tenía guardada (src/components/escaner/Escaner.tsx).

/** Un celular anotado en un puesto: para listarlos en el panel y para decidir si su ficha sigue valiendo. */
export interface ScannerSessionRow {
  scannerId: string;
  /** El código del puesto con que se anotó (el de la ficha). */
  code: string;
  firstSeenAt: string;
  /** La última vez que este celular habló con el servidor con la ficha de este puesto. */
  lastSeenAt: string;
  /** Cuándo lo sacó quien organiza, o null si sigue dentro. */
  revokedAt: string | null;
}

/** Cada cuánto se vuelve a escribir la última vista de un celular que no para de hablar con el servidor. */
export const SEEN_EVERY_MS = 30_000;

let hayTabla = false;

/**
 * Postgres se migra aparte del despliegue: sin la 028 todavía, el escáner y el panel siguen como antes, sin lista de
 * celulares. Se recuerda que la tabla está, nunca que falta. SQLite migra al abrir.
 */
async function conTabla(): Promise<boolean> {
  if (hayTabla) return true;
  const db = getDb();
  hayTabla = db.dialect !== "postgres" || (await db.one("SELECT to_regclass('scanner_sessions') IS NOT NULL AS si"))?.si === true;
  return hayTabla;
}

const iso = (n: number): string => new Date(n).toISOString();

/**
 * Anota que un celular sigue conectado con su ficha (lo que llega a sync, buscar, agregar y a pedir la foto con la
 * ficha). Si lo sacaron, no lo toca y devuelve false: la conexión de un celular sacado no convalida la baja ni mueve su
 * última vista. Si nunca lo anotaron (una base renovada, una ficha de antes), lo deja anotado y vuelve "true".
 */
export async function markScannerSeen(eventId: string, code: string, scannerId: string, now: number = Date.now()): Promise<boolean> {
  if (!(await conTabla())) return true;
  const db = getDb();
  const row = await db.one("SELECT revoked_at, last_seen_at FROM scanner_sessions WHERE event_id = ? AND code = ? AND scanner_id = ?", [eventId, code, scannerId]);
  if (!row) return await reopenScanner(eventId, code, scannerId, now);
  if (row.revoked_at) return false;
  // La baja se mira en cada pedido; la vista no hace falta escribirla en cada uno: son dos por persona en la fila.
  if (now - Date.parse(String(row.last_seen_at)) < SEEN_EVERY_MS) return true;
  await db.run("UPDATE scanner_sessions SET last_seen_at = ? WHERE event_id = ? AND code = ? AND scanner_id = ?", [iso(now), eventId, code, scannerId]);
  return true;
}

/**
 * Un celular que abre el puesto de nuevo con el código: queda anotado (o vuelve a estar) sin baja, con la vista puesta
 * en ahora. Es el único camino que borra una baja: quien tiene el código formal vuelve a entrar, su ficha vieja no.
 */
export async function reopenScanner(eventId: string, code: string, scannerId: string, now: number = Date.now()): Promise<boolean> {
  if (!(await conTabla())) return true;
  const at = iso(now);
  const changed = await getDb().run(
    `INSERT INTO scanner_sessions (event_id, code, scanner_id, first_seen_at, last_seen_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)
     ON CONFLICT (event_id, code, scanner_id) DO UPDATE SET last_seen_at = excluded.last_seen_at, revoked_at = NULL`,
    [eventId, code, scannerId, at, at],
  );
  return changed > 0;
}

/**
 * Saca a un celular de un puesto: su ficha deja de valer al toque (`session_revoked`) y los demás siguen. Solo si
 * estaba anotado y no le habían sacado ya (sacar dos veces es lo mismo que una y no lo mueve otra vez).
 */
export async function revokeScanner(eventId: string, code: string, scannerId: string, now: number = Date.now()): Promise<boolean> {
  if (!(await conTabla())) return false;
  const changed = await getDb().run(
    "UPDATE scanner_sessions SET revoked_at = ? WHERE event_id = ? AND code = ? AND scanner_id = ? AND revoked_at IS NULL",
    [iso(now), eventId, code, scannerId],
  );
  return changed > 0;
}

/** Si a ese celular lo sacaron de ese puesto. Solo mira: lo pregunta una ficha vencida, que no mueve ninguna vista. */
export async function isScannerRevoked(eventId: string, code: string, scannerId: string): Promise<boolean> {
  if (!(await conTabla())) return false;
  return Boolean(await getDb().one("SELECT 1 AS yes FROM scanner_sessions WHERE event_id = ? AND code = ? AND scanner_id = ? AND revoked_at IS NOT NULL", [eventId, code, scannerId]));
}

/** Olvida a los celulares de un código que se cambió: no van a ningún puesto nuevo, y su baja no queda huérfana. */
export async function forgetScanners(eventId: string, code: string): Promise<void> {
  if (await conTabla()) await getDb().run("DELETE FROM scanner_sessions WHERE event_id = ? AND code = ?", [eventId, code]);
}

/** Los celulares de un evento, por puesto, del más reciente al más viejo; los sacados al final, por la hora de su baja. */
export async function scannerSessionsByEvent(eventId: string): Promise<ScannerSessionRow[]> {
  if (!(await conTabla())) return [];
  const rows = await getDb().all(
    "SELECT code, scanner_id, first_seen_at, last_seen_at, revoked_at FROM scanner_sessions WHERE event_id = ? ORDER BY last_seen_at DESC",
    [eventId],
  );
  const rowsMapped = rows.map((row) => ({
    code: String(row.code),
    scannerId: String(row.scanner_id),
    firstSeenAt: String(row.first_seen_at),
    lastSeenAt: String(row.last_seen_at),
    revokedAt: row.revoked_at == null ? null : String(row.revoked_at),
  }));
  rowsMapped.sort((a, b) => Number(a.revokedAt !== null) - Number(b.revokedAt !== null) || b.lastSeenAt.localeCompare(a.lastSeenAt));
  return rowsMapped;
}
