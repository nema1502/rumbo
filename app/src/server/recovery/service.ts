import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../base/comun.ts";
import { getDb } from "../base/index.ts";
import { getMailer, type Mailer } from "../mailer.ts";
import { passkeyOrigin } from "../passkeys/config.ts";
import { emailKey, type OrganizerSession } from "../repo.ts";

const LINK_MS = 15 * 60_000;
const DAY = 24 * 3600_000;
const secret = () => randomBytes(32).toString("base64url");
const valid = (token: string) => /^[\w-]{43}$/.test(token);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const recipientKey = (email: string) => digest(emailKey(email));
const context = (id: string) => `recovery:${id}:email`;

async function send(mailer: Mailer, to: string, subject: string, text: string): Promise<boolean> {
  try {
    return mailer.kind === "resend" && (await mailer.send({ to, subject: `Rumbo · ${subject}`, text })).outcome === "sent";
  } catch {
    // El error del transporte puede incluir la dirección o el enlace.
    return false;
  }
}

export async function verifiedAccountEmail(organizerId: string): Promise<string | null> {
  if (!passkeyOrigin()) return null;
  try {
    const db = getDb();
    const row = await db.one("SELECT email FROM recovery_accounts WHERE organizer_id = ?", [organizerId]);
    return row ? db.secrets.openText(row.email, context(organizerId)) : null;
  } catch {
    // Durante el despliegue puede estar la 051 sin la 052. No conceder acceso.
    return null;
  }
}

export async function sendConfirmation(mailer: Mailer, origin: string, session: OrganizerSession, email: string): Promise<boolean> {
  const db = getDb();
  const id = session.organizerId;
  const token = secret();
  const now = Date.now();
  const reserved = await db.run(
    `INSERT INTO recovery_confirmations (organizer_id, session_id, recipient, email, token_hash, expires_at)
     SELECT s.organizer_id, s.id, ?, ?, ?, ? FROM organizer_sessions s JOIN passkey_sessions p ON p.session_id = s.id
     WHERE s.id = ? AND s.organizer_id = ? AND s.created_at > ? AND s.expires_at > ?
       AND NOT EXISTS (SELECT 1 FROM recovery_accounts WHERE organizer_id = s.organizer_id)
     ON CONFLICT (organizer_id) DO UPDATE SET session_id = excluded.session_id,
     recipient = excluded.recipient, email = excluded.email, token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
    [recipientKey(email), db.secrets.sealText(email, context(id)), digest(token), now + LINK_MS,
      session.id, id, new Date(now - 5 * 60_000).toISOString(), new Date(now).toISOString()],
  );
  if (!reserved) return false;
  const sent = await send(mailer, email, "Confirmá tu correo / Confirm your email",
    `Solo si pediste asociar este correo a tu cuenta para cambiar tu llave, abrí el enlace en el mismo navegador y sin cerrar sesión. Vence en 15 minutos.\nOnly if you asked to link this address to your account for passkey recovery, open the link in the same browser while still signed in. Expires in 15 minutes.\n\n${origin}/recuperar#confirm=${token}`);
  if (!sent) await db.run("DELETE FROM recovery_confirmations WHERE token_hash = ?", [digest(token)]);
  return sent;
}

export async function confirmEmail(token: string, sessionId: string): Promise<boolean> {
  if (!valid(token) || !sessionId) return false;
  return getDb().transaction(async db => {
    const now = Date.now();
    // Comprobar y consumir juntos: ni siquiera otra sesión de la misma cuenta gasta este enlace.
    const row = await db.one(`DELETE FROM recovery_confirmations
      WHERE token_hash = ? AND expires_at > ? AND session_id = ?
        AND EXISTS (SELECT 1 FROM organizer_sessions s JOIN passkey_sessions p ON p.session_id = s.id
          WHERE s.id = recovery_confirmations.session_id AND s.organizer_id = recovery_confirmations.organizer_id
            AND s.expires_at > ?)
      RETURNING organizer_id, recipient, email`, [digest(token), now, sessionId, new Date(now).toISOString()]);
    if (!row) return false;
    return !!await db.run(`INSERT INTO recovery_accounts (organizer_id, recipient, email)
      VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, [String(row.organizer_id), String(row.recipient), row.email as string | Uint8Array]);
  });
}

/** No reiniciar una espera ni invalidar un enlace vigente a pedido de terceros. */
export async function requestRecovery(mailer: Mailer, origin: string, email: string): Promise<void> {
  const db = getDb();
  const token = secret();
  const now = Date.now();
  const row = await db.one(`UPDATE recovery_accounts SET link_hash = ?, recovery_hash = NULL, ready_at = NULL, expires_at = ?
    WHERE recipient = ? AND (expires_at IS NULL OR expires_at <= ?) RETURNING organizer_id, email`,
    [digest(token), now + LINK_MS, recipientKey(email), now]);
  if (!row) return;
  // Nunca a un alias que escribió quien pidió el cambio.
  const to = db.secrets.openText(row.email, context(String(row.organizer_id)));
  const sent = await send(mailer, to, "Recuperar tu cuenta / Recover your account",
    `Pedí cambiar tu llave solo si perdiste el acceso. Si no fuiste vos, ignorá este correo. Vence en 15 minutos.\nRequest a new passkey only if you lost access. Otherwise ignore this message. Expires in 15 minutes.\n\n${origin}/recuperar#start=${token}`);
  if (!sent) await db.run("UPDATE recovery_accounts SET link_hash = NULL, expires_at = NULL WHERE link_hash = ?", [digest(token)]);
}

export async function startRecovery(mailer: Mailer, token: string) {
  if (!valid(token)) return null;
  const db = getDb();
  const recovery = secret();
  const hash = digest(recovery);
  // Reserva breve, sin ready_at: el enlace ya se gastó pero todavía no se puede cambiar la llave.
  const now = Date.now();
  const row = await db.one(`UPDATE recovery_accounts SET link_hash = NULL, recovery_hash = ?, expires_at = ?
    WHERE link_hash = ? AND expires_at > ? RETURNING organizer_id, email`, [hash, now + LINK_MS, digest(token), now]);
  if (!row) return null;
  const to = db.secrets.openText(row.email, context(String(row.organizer_id)));
  if (!await send(mailer, to, "Pedido de cambio de llave / Passkey change requested",
    "En 24 horas se podrá cambiar tu llave y habrá un día para hacerlo. Si no fuiste vos, cancelá el pedido con tu llave actual desde tu cuenta en Rumbo.\nYour passkey can be replaced in 24 hours, for one day. If this wasn't you, cancel the request from your Rumbo account with your current passkey.")) {
    await db.run("UPDATE recovery_accounts SET recovery_hash = NULL, expires_at = NULL WHERE recovery_hash = ?", [hash]);
    return null;
  }
  const readyAt = Date.now() + DAY;
  // Si la llave anterior canceló durante el aviso, no resucitar el pedido.
  const activated = await db.run(`UPDATE recovery_accounts SET ready_at = ?, expires_at = ?
    WHERE recovery_hash = ? AND expires_at > ?`, [readyAt, readyAt + DAY, hash, Date.now()]);
  return activated ? { recovery, readyAt } : null;
}

export async function recoveryOwner(token: string): Promise<string | null> {
  if (!valid(token) || !passkeyOrigin() || getMailer().kind !== "resend") return null;
  const now = Date.now();
  const row = await getDb().one(`SELECT organizer_id FROM recovery_accounts
    WHERE recovery_hash = ? AND ready_at <= ? AND expires_at > ?`, [digest(token), now, now]);
  return row ? String(row.organizer_id) : null;
}

// Las dos operaciones escriben la misma fila dentro de la transacción que verifica la llave.
const clear = "UPDATE recovery_accounts SET recovery_hash = NULL, link_hash = NULL, ready_at = NULL, expires_at = NULL WHERE organizer_id = ?";
export async function consumeRecovery(db: Db, token: string, organizerId: string): Promise<boolean> {
  if (!valid(token) || !passkeyOrigin() || getMailer().kind !== "resend") return false;
  const now = Date.now();
  return !!await db.run(`${clear} AND recovery_hash = ? AND ready_at <= ? AND expires_at > ?`, [organizerId, digest(token), now, now]);
}

export async function cancelRecovery(db: Db, organizerId: string): Promise<boolean> {
  return !!await db.run(`${clear} AND expires_at > ? AND (link_hash IS NOT NULL OR recovery_hash IS NOT NULL)`, [organizerId, Date.now()]);
}

export async function notifyReplacement(organizerId: string): Promise<void> {
  const email = await verifiedAccountEmail(organizerId);
  if (email && !await send(getMailer(), email, "Llave cambiada / Passkey replaced",
    "Cambió tu llave de Rumbo. Se cerraron las sesiones anteriores.\nYour Rumbo passkey was replaced. Previous sessions were closed.")) {
    console.warn("[recuperación] No se pudo enviar el aviso de cambio de llave.");
  }
}
