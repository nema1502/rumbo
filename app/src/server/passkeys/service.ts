import { randomBytes, randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { decodeAttestationObject, decodeClientDataJSON } from "@simplewebauthn/server/helpers";
import type { Db, Row } from "../base/comun.ts";
import { getDb } from "../base/index.ts";
import { claimAccountGrants } from "../coorganizar.ts";
import { cleanOrganizerName, openOrganizerSession, resolveOrganizerSession, sessionIdOf } from "../organizador.ts";
import { getRepo, SqlRepo } from "../repo.ts";

export const TTL = 180_000;
const FRESH = 5 * 60_000;
export const actions = ["signup", "link", "replace", "login", "cancel"] as const;
export interface Ceremony {
  action: typeof actions[number];
  recovery?: string;
  response?: RegistrationResponseJSON | AuthenticationResponseJSON;
  name?: string;
}

function check(value: unknown): asserts value {
  if (!value) throw new Error("Prueba no válida");
}

async function legacyOwner(db: Db, token: string, lock = false) {
  const row = await db.one(
    `SELECT s.organizer_id, s.created_at, s.expires_at FROM organizer_sessions s JOIN organizers o ON o.id = s.organizer_id
     WHERE s.id = ? AND o.provider = 'pollar' AND NOT EXISTS (SELECT 1 FROM passkey_credentials WHERE organizer_id = o.id)
     ${lock && db.dialect === "postgres" ? "FOR UPDATE OF s" : ""}`,
    [sessionIdOf(token)],
  );
  const now = Date.now();
  check(row && Date.parse(String(row.created_at)) > now - FRESH && Date.parse(String(row.expires_at)) > now);
  return String(row.organizer_id);
}

export async function begin(origin: string, token: string, { action, recovery }: Ceremony) {
  const db = getDb();
  const rpID = new URL(origin).hostname;
  let owner = null;
  let binding = null;
  if (action === "link") {
    owner = await legacyOwner(db, token);
    binding = sessionIdOf(token);
  } else if (action === "replace") {
    check(typeof recovery === "string" && recovery);
    owner = await (await import("../recovery/service.ts")).recoveryOwner(recovery);
    check(owner);
    binding = sessionIdOf(recovery);
  } else if (action === "cancel" && token) {
    // El selector puede ofrecer llaves de varias cuentas del mismo dispositivo.
    const active = await resolveOrganizerSession(getRepo(), token);
    owner = active?.organizer.id ?? null;
    binding = sessionIdOf(token);
  } else if (action === "signup") {
    owner = randomUUID();
  }
  // Una cuenta nueva no comparte identificador con una billetera. El selector no revela correo ni clave pública.
  const options = owner && action !== "cancel"
    ? await generateRegistrationOptions({
        rpID, rpName: "Rumbo", userName: `Rumbo · ${owner.slice(0, 8)}`, timeout: TTL, attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "required" }, extensions: { credProps: true },
      })
    : await generateAuthenticationOptions({ rpID, userVerification: "required", timeout: TTL });
  const browser = randomBytes(32).toString("base64url");
  await db.run("DELETE FROM passkey_challenges WHERE expires_at <= ?", [Date.now()]);
  await db.run(
    `INSERT INTO passkey_challenges (id, challenge, origin, purpose, organizer_id, binding, user_handle, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionIdOf(browser), options.challenge, origin, action, owner, binding, "user" in options ? options.user.id : null, Date.now() + TTL],
  );
  return { options, browser };
}

// Orden único para ingreso, vinculación, cancelación y reemplazo. SQLite ya toma BEGIN IMMEDIATE.
async function lockAccount(tx: Db, id: string) {
  const lock = tx.dialect === "postgres" ? " FOR UPDATE" : "";
  check(await tx.one(`SELECT id FROM organizers WHERE id = ?${lock}`, [id]));
}

async function register(tx: Db, owner: string, token: string, body: Ceremony, challenge: Row) {
  const at = new Date().toISOString();
  if (body.action === "signup") {
    await tx.run(
      `INSERT INTO organizers (id, public_key, provider, name, created_at, last_login_at) VALUES (?, ?, 'passkey', ?, ?, ?)`,
      [owner, `passkey:${randomUUID()}`, cleanOrganizerName(body.name), at, at],
    );
    return;
  }
  await lockAccount(tx, owner);
  if (body.action === "link") {
    check(challenge.binding === sessionIdOf(token) && await legacyOwner(tx, token, true) === owner);
  } else {
    const { recovery } = body;
    check(body.action === "replace" && typeof recovery === "string" && challenge.binding === sessionIdOf(recovery));
    const { consumeRecovery } = await import("../recovery/service.ts");
    check(await consumeRecovery(tx, recovery, owner));
    check(await tx.run("DELETE FROM passkey_credentials WHERE organizer_id = ? AND id <> ?", [owner, body.response!.id]));
  }
  await tx.run("DELETE FROM organizer_sessions WHERE organizer_id = ?", [owner]);
}

async function issue(tx: Db, owner: string, token: string) {
  if (token) await tx.run("DELETE FROM organizer_sessions WHERE id = ?", [sessionIdOf(token)]);
  await tx.run("UPDATE organizers SET last_login_at = ? WHERE id = ?", [new Date().toISOString(), owner]);
  const fresh = await openOrganizerSession(new SqlRepo(tx), owner);
  await tx.run("INSERT INTO passkey_sessions (session_id) VALUES (?)", [sessionIdOf(fresh)]);
  return fresh;
}

export async function finish(origin: string, token: string, browser: string, body: Ceremony) {
  const db = getDb();
  // Fuera de la transacción: una firma inválida también gasta el desafío.
  const row = await db.one("DELETE FROM passkey_challenges WHERE id = ? RETURNING *", [sessionIdOf(browser)]);
  check(row && row.origin === origin && row.purpose === body.action && Number(row.expires_at) > Date.now());
  const expected = {
    expectedChallenge: String(row.challenge), expectedOrigin: origin, expectedRPID: new URL(origin).hostname, requireUserVerification: true,
  };
  const response = body.response;
  check(response && typeof response.id === "string" && /^[\w-]{1,1364}$/.test(response.id) && response.rawId === response.id);
  // También sin topOrigin (Safari): nunca admitir la ceremonia incrustada en otro origen.
  check(!decodeClientDataJSON(response.response.clientDataJSON).crossOrigin);
  let owner: string;
  let fresh: string | null;
  if (body.action === "login" || body.action === "cancel") {
    const key = await db.one("SELECT * FROM passkey_credentials WHERE id = ?", [response.id]);
    check(key && "userHandle" in response.response && response.response.userHandle === key.user_handle);
    owner = String(key.organizer_id);
    if (body.action === "cancel") {
      check(row.binding === (token ? sessionIdOf(token) : null));
      check(row.organizer_id === null || row.organizer_id === owner);
    }
    const result = await verifyAuthenticationResponse({
      ...expected, response: response as AuthenticationResponseJSON,
      credential: { id: response.id, publicKey: Buffer.from(String(key.public_key), "base64url"), counter: Number(key.sign_count) },
    });
    check(result.verified);
    fresh = await db.transaction(async (tx) => {
      await lockAccount(tx, owner);
      // Si cambió la llave o avanzó el contador mientras se verificaba, no emitir una sesión con la prueba anterior.
      check(await tx.run(
        "UPDATE passkey_credentials SET sign_count = ? WHERE id = ? AND organizer_id = ? AND user_handle = ? AND sign_count = ?",
        [result.authenticationInfo.newCounter, response.id, owner, String(key.user_handle), Number(key.sign_count)],
      ));
      if (body.action === "cancel") {
        check(await (await import("../recovery/service.ts")).cancelRecovery(tx, owner));
        return null;
      }
      return issue(tx, owner, token);
    });
  } else {
    owner = String(row.organizer_id);
    check("attestationObject" in response.response && response.clientExtensionResults?.credProps?.rk !== false);
    const object = decodeAttestationObject(Buffer.from(response.response.attestationObject, "base64url"));
    check(object.get("fmt") === "none");
    const result = await verifyRegistrationResponse({ ...expected, response: response as RegistrationResponseJSON });
    check(result.verified);
    const key = result.registrationInfo.credential;
    check(key.id === response.id);
    fresh = await db.transaction(async (tx) => {
      await register(tx, owner, token, body, row);
      await tx.run(
        "INSERT INTO passkey_credentials (id, organizer_id, user_handle, public_key, sign_count) VALUES (?, ?, ?, ?, ?)",
        [key.id, owner, String(row.user_handle), Buffer.from(key.publicKey).toString("base64url"), key.counter],
      );
      return issue(tx, owner, token);
    });
  }
  if (body.action === "replace") await (await import("../recovery/service.ts")).notifyReplacement(owner);
  if (fresh) {
    const organizer = await getRepo().getOrganizerById(owner);
    if (organizer) await claimAccountGrants(organizer);
  }
  return fresh;
}
