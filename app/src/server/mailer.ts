// Los correos: el enlace personal, el recordatorio y el aviso de que se van a borrar datos.
// Nunca llaves ni contraseñas en un correo. Quien manda un correo recibe un resultado honesto: "sent" si de
// verdad salió, "not_configured" si en este servidor todavía no hay con qué mandarlo (y entonces el enlace se
// muestra en pantalla, o quien organiza lo baja en CSV). DevMailer escribe cada correo en data/correos/ en
// desarrollo y no manda nada en producción; ResendMailer requiere configuración explícita.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { makeT, type Lang } from "../i18n/index.ts";
import { isEmailShaped } from "../lib/correo.ts";
import { getDb, type Db } from "./base/index.ts";
import { baseUrl, dataDir, getEnv } from "./env.ts";
import { emailKey, normalizeEmail } from "./repo.ts";
import { describeForLog } from "./log.ts";

export interface Mail {
  to: string;
  subject: string;
  /** El texto plano siempre va: es lo que se lee cuando el HTML no carga. */
  text: string;
  html?: string;
}

/** Qué pasó con el correo: salió, o este servidor no tiene con qué mandarlo (nadie lo recibió). */
export type MailOutcome = "sent" | "not_configured";

export interface MailResult {
  /** El id del envío (o del archivo, en desarrollo); null si no salió. */
  id: string | null;
  outcome: MailOutcome;
}

export interface Mailer {
  readonly kind: "dev" | "resend" | "none";
  send(mail: Mail): Promise<MailResult>;
}

const NOT_CONFIGURED: MailResult = { id: null, outcome: "not_configured" };

/** El dominio de un correo, para el registro del servidor: nunca el correo entero. */
const domainOf = (email: string): string => email.slice(email.lastIndexOf("@") + 1).trim().toLowerCase() || "?";

/**
 * El correo de desarrollo: escribe cada uno en data/correos/<fecha>-<para>.txt. En el registro va solo el
 * dominio y dónde quedó el archivo, nunca el texto (lleva el enlace personal con su clave). En producción no
 * escribe ni dice nada y contesta "not_configured": un correo que no sale no se cuenta como enviado.
 */
export class DevMailer implements Mailer {
  readonly kind = "dev" as const;
  private readonly dir: string | null;

  constructor(dir: string | null = null) {
    this.dir = dir;
  }

  async send(mail: Mail): Promise<MailResult> {
    if (process.env.NODE_ENV === "production") return NOT_CONFIGURED;
    try {
      const dir = this.dir ?? path.join(dataDir(), "correos");
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const to = mail.to.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, "_");
      const file = path.join(dir, `${stamp}-${to}.txt`);
      const body = [`Para: ${mail.to}`, `Asunto: ${mail.subject}`, "", mail.text, ...(mail.html ? ["", "--- html ---", mail.html] : [])].join("\n");
      fs.writeFileSync(file, body, "utf8");
      // Al registro va el dominio y la carpeta: el nombre del archivo lleva el correo, y el texto el enlace.
      console.log(`[correo] Un correo a ${domainOf(mail.to)}, "${mail.subject}": guardado en ${dir}`);
      return { id: path.basename(file), outcome: "sent" };
    } catch (error) {
      console.warn(`[correo] No se pudo guardar el correo de desarrollo: ${describeForLog(error)}`);
      return NOT_CONFIGURED;
    }
  }
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const isSample = (to: string) => normalizeEmail(to).endsWith("@example.com");
const recipientKey = (to: string) => digest(emailKey(to));
const DAILY_RECIPIENT = 3;
const DAILY_EVENT = 100;
const CONFIRMATION_DAYS = 7;
class MailLimit extends Error {}

type Transport = Pick<Mailer, "send"> & { readonly kind?: Mailer["kind"] };

/** Con estos no sale ningún correo: se contesta enseguida, sin tocar la base, y nadie queda esperando una confirmación. */
const sendsNothing = (transport: Transport): boolean =>
  transport.kind === "none" || (transport instanceof ResendMailer && !transport.configured) || (transport instanceof DevMailer && process.env.NODE_ENV === "production");

/** El panel solo ofrece envíos reales, no los archivos locales de desarrollo. */
export function canSendMail(transport: Mailer = getMailer()): boolean {
  return transport.kind === "resend" && !sendsNothing(transport);
}

// Un pase por persona y evento. La presencia de esta fila indica entrega aceptada, no un intento.
// Se guarda aparte de los dos cupos para que ni los fallos ni las confirmaciones alteren la fila.
const deliveredPrefix = (eventId: string) => `delivered:${digest(eventId)}:`;

export async function deliveredToday(eventId: string, transport: Transport) {
  if (sendsNothing(transport)) return () => false;
  const prefix = deliveredPrefix(eventId);
  const rows = await getDb().all("SELECT bucket FROM mail_daily WHERE day_utc = ? AND bucket LIKE ?", [new Date().toISOString().slice(0, 10), prefix + "%"]);
  const delivered = new Set(rows.map(row => row.bucket));
  return (passId: string) => delivered.has(prefix + digest(passId));
}

/** Única salida de las credenciales, también para transportes inyectados. Se reserva antes de tocar el
 * transporte: un error de entrega ambiguo consume el intento, pero nunca se espera al proveedor con la
 * transacción abierta. Una dirección pendiente no recibe ni recordatorios ni otra confirmación, hasta que
 * la que tiene vence: el propio correo dice que lo ignore quien no lo pidió, y esa persona se puede inscribir después. */
export async function sendGuarded(
  mail: Mail, eventId: string, passId: string, lang: Lang,
  transport: Transport = getMailer(),
  budgetClock: () => Date = () => new Date(),
): Promise<MailOutcome | "blocked" | "confirmation"> {
  if (sendsNothing(transport)) return "not_configured";
  if (!validMailbox(mail.to) || (transport instanceof ResendMailer && isSample(mail.to))) return "blocked";
  const db = getDb();
  const recipient = recipientKey(mail.to);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = digest(token);
  const buckets = [[`recipient:${recipient}`, DAILY_RECIPIENT], [`event:${eventId}`, DAILY_EVENT]] as const;
  const utcDay = () => budgetClock().toISOString().slice(0, 10);
  type Reservation = { day: string; first: boolean };
  async function release(tx: Db, reservation: Reservation) {
    if (reservation.first) await tx.run("DELETE FROM mail_recipients WHERE token_hash = ?", [tokenHash]);
    for (const [bucket] of buckets) {
      await tx.run("UPDATE mail_daily SET attempts = attempts - 1 WHERE bucket = ? AND day_utc = ?", [bucket, reservation.day]);
    }
  }

  const t = makeT(lang);
  const confirmation = {
    to: mail.to,
    subject: t("evento.confirmar.titulo"),
    text: `${t("evento.confirmar.texto")}\n\n${baseUrl()}/confirmar?lang=${lang}#${token}`,
  };
  let previous: Reservation | undefined;
  for (;;) {
    const stale = previous;
    let day: string | undefined;
    let reservation: Reservation;
    try {
      reservation = await db.transaction(async (tx) => {
        // Si el COMMIT anterior cruzó medianoche, trasladar ambos cupos y la ficha juntos.
        if (stale) await release(tx, stale);
        day = utcDay();
        // La fila confirmada no tiene vencimiento, así que nunca se pisa.
        const first = await tx.run(
          `INSERT INTO mail_recipients (recipient, token_hash, expires_at, pass_id, lang) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (recipient) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at,
             pass_id = excluded.pass_id, lang = excluded.lang WHERE mail_recipients.expires_at <= ?`,
          [recipient, tokenHash, new Date(Date.now() + CONFIRMATION_DAYS * 86400000).toISOString(), passId, lang, new Date().toISOString()],
        );
        if (!first && !await tx.one("SELECT 1 FROM mail_recipients WHERE recipient = ? AND token_hash IS NULL", [recipient])) throw new MailLimit();
        // El UPSERT bloquea la fila también entre instancias. Si falta un cupo se deshace todo, incluida la ficha.
        for (const [bucket, limit] of buckets) {
          const reserved = await tx.run(
            `INSERT INTO mail_daily (bucket, day_utc, attempts) VALUES (?, ?, 1)
             ON CONFLICT (bucket, day_utc) DO UPDATE SET attempts = mail_daily.attempts + 1 WHERE mail_daily.attempts < ?`,
            [bucket, day, limit],
          );
          if (!reserved) throw new MailLimit();
        }
        return { day, first: first === 1 };
      });
    } catch (error) {
      // El rollback también deshizo la devolución de la reserva anterior.
      if (stale) await db.transaction(tx => release(tx, stale));
      if (!(error instanceof MailLimit)) throw error;
      if (day === utcDay()) return "blocked";
      previous = undefined;
      continue;
    }

    // Sin esperas entre la comprobación y la llamada al transporte.
    if (reservation.day !== utcDay()) {
      previous = reservation;
      continue;
    }
    let result: MailResult;
    try {
      result = await transport.send(reservation.first ? confirmation : mail);
    } catch (error) {
      // No se sabe si salió, así que el intento queda gastado. Pero la próxima vez se manda otra confirmación: si no, la dirección
      // se quedaba una semana esperando una que quizá no existe.
      if (reservation.first) await db.run("DELETE FROM mail_recipients WHERE token_hash = ?", [tokenHash]);
      throw error;
    }
    if (!reservation.first && result?.outcome === "sent") {
      try {
        await db.run(
          "INSERT INTO mail_daily (bucket, day_utc, attempts) VALUES (?, ?, 0) ON CONFLICT (bucket, day_utc) DO NOTHING",
          [deliveredPrefix(eventId) + digest(passId), utcDay()],
        );
      } catch {
        // Ya salió: no invitar a repetirlo ni saltarse el freno de diez minutos por un fallo al ordenar la cola.
        console.warn("[correo] No se pudo registrar el envío para ordenar los recordatorios.");
      }
    }
    if (result?.outcome !== "not_configured") return reservation.first ? "confirmation" : "sent";
    await db.transaction(tx => release(tx, reservation));
    return "not_configured";
  }
}

/** Olvida una dirección: si la confirmaron y cuántos correos recibió. Es su huella, y con el correo a mano se podría reconocer. */
export async function forgetRecipient(tx: Db, email: string): Promise<void> {
  const recipient = recipientKey(email);
  await tx.run("DELETE FROM mail_recipients WHERE recipient = ?", [recipient]);
  await tx.run("DELETE FROM mail_daily WHERE bucket = ?", [`recipient:${recipient}`]);
}

/** Solo el POST explícito consume la ficha. La fila confirmada no conserva datos del pase. */
export async function confirmRecipient(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  return getDb().transaction(async (tx) => {
    const hash = digest(token);
    const row = await tx.one("SELECT recipient, pass_id, lang FROM mail_recipients WHERE token_hash = ?", [hash]);
    if (!row) return null;
    const changed = await tx.run(
      `UPDATE mail_recipients SET token_hash = NULL, expires_at = NULL, pass_id = NULL, lang = NULL
       WHERE token_hash = ? AND expires_at > ?`, [hash, new Date().toISOString()],
    );
    if (!changed) return null;
    const lang: Lang = row.lang === "en" ? "en" : "es";
    return { passId: String(row.pass_id), lang, matches: (email: string) => recipientKey(email) === row.recipient };
  });
}

// Una sola dirección simple, sin nombre de presentación ni listas.
function validMailbox(address: string): boolean {
  if (typeof address !== "string" || !isEmailShaped(address)) return false;
  const [local, domain] = address.split("@");
  return local.length <= 64 && local.split(".").every(part => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i.test(part))
    && domain.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export class ResendMailer implements Mailer {
  readonly kind = "resend" as const;
  readonly configured: boolean;
  private readonly apiKey: string;
  private readonly from: string;

  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey;
    this.from = from;
    this.configured = /^re_[a-zA-Z0-9_-]+$/.test(apiKey) && validMailbox(from);
  }

  async send({ to, subject, text, html }: Mail): Promise<MailResult> {
    if (!this.configured || !validMailbox(to) || isSample(to)) return NOT_CONFIGURED;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ from: this.from, to, subject, text, html }),
      });
      if (response.ok) {
        const { id } = await response.json();
        if (typeof id === "string" && id.trim()) return { id, outcome: "sent" };
      }
    } catch {
      // Ni el error de red ni la respuesta deben llegar al registro: pueden incluir el pedido.
    }
    throw new Error("Resend: envío fallido");
  }
}

/** Cuando ni siquiera se pudo armar el correo de desarrollo: nada sale, y nadie recibe un 500 por eso. */
class NullMailer implements Mailer {
  readonly kind = "none" as const;
  async send(): Promise<MailResult> {
    return NOT_CONFIGURED;
  }
}

declare global {
  /** Un correo de mentira para las pruebas y las capturas. En producción se ignora. */
  var __rumboMailer: Mailer | undefined;
}

export function getMailer(): Mailer {
  if (globalThis.__rumboMailer && process.env.NODE_ENV !== "production") return globalThis.__rumboMailer;
  const kind = getEnv("RUMBO_MAILER", "dev");
  try {
    return kind === "resend" ? new ResendMailer(getEnv("RESEND_API_KEY", ""), getEnv("RESEND_FROM", "")) : new DevMailer();
  } catch (error) {
    console.warn(`[correo] No se pudo preparar el correo (${kind}): ${describeForLog(error)}`);
    return new NullMailer();
  }
}
