// El personaje que cada quien arma a su gusto (components/scene/person/character.ts): dónde queda guardado y quién lo puede cambiar.
//
// Cada credencial tiene el suyo, y la cuenta, si la persona tiene una, también: así lo hereda en el evento que viene. Con el enlace de una
// credencial se cambia esa y ninguna otra. Con la cuenta abierta es uno solo: cambia en la cuenta y en todas las credenciales que son suyas.
import { decodeCharacter } from "../components/scene/person/character.ts";
import { getDb, marks, type Db, type SqlValue } from "./base/index.ts";
import { verifyAccessKey } from "./evento/acceso.ts";
import { pollarPerson } from "./pollar-persona.ts";
import { SqlRepo, type Organizer } from "./repo.ts";

// Mientras falta la 054 se sigue dibujando por nombre. Los demás errores no se ocultan.
async function characters(sql: string, params: SqlValue[], db: Db = getDb()): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  try {
    for (const row of await db.all(sql, params)) {
      if (decodeCharacter(row.code)) result.set(String(row.id), String(row.code));
    }
  } catch (error) {
    if (!/no such table: (account|pass)_characters|relation "(account|pass)_characters" does not exist/.test(String(error))) throw error;
  }
  return result;
}

export async function accountCharacter(organizerId: string, db?: Db): Promise<string | null> {
  return (await characters("SELECT organizer_id AS id, code FROM account_characters WHERE organizer_id = ?", [organizerId], db)).get(organizerId) ?? null;
}

export async function passCharacter(passId: string): Promise<string | null> {
  return (await characters("SELECT pass_id AS id, code FROM pass_characters WHERE pass_id = ?", [passId])).get(passId) ?? null;
}

const active = "p.status <> 'pending' AND p.revoked_at IS NULL";
export function eventCharacters(eventId: string): Promise<Map<string, string>> {
  return characters(`SELECT p.id, c.code FROM passes p JOIN pass_characters c ON c.pass_id = p.id WHERE p.event_id = ? AND ${active}`, [eventId]);
}

/** El de cada una de esas credenciales, para quien ya sabe que son suyas. */
export async function charactersOf(passIds: readonly string[]): Promise<Map<string, string>> {
  if (passIds.length === 0) return new Map();
  return characters(`SELECT pass_id AS id, code FROM pass_characters WHERE pass_id IN (${marks(passIds)})`, [...passIds]);
}

/** El de la cuenta. Si nunca eligió uno ahí, el último que armó en una credencial a nombre de esa cuenta, con su enlace y sin entrar. */
async function characterToInherit(organizer: Organizer, db?: Db): Promise<string | null> {
  const own = await accountCharacter(organizer.id, db);
  if (own) return own;
  const made = await characters(`SELECT p.id, c.code FROM passes p JOIN pass_characters c ON c.pass_id = p.id JOIN events e ON e.id = p.event_id
    WHERE p.account = ? AND e.published = TRUE AND ${active} ORDER BY p.created_at DESC, p.id LIMIT 1`, [organizer.publicKey], db);
  return [...made.values()][0] ?? null;
}

// La misma selección para poner y quitar. En Postgres se bloquean los pases en orden estable. A una credencial que ya se borró no se le
// vuelve a poner: el dibujo dice cómo es esa persona.
async function project(tx: Db, code: string | null, condition: string, params: SqlValue[]) {
  const lock = tx.dialect === "postgres" ? " FOR UPDATE OF p" : "";
  const ids = `SELECT p.id FROM passes p JOIN events e ON e.id = p.event_id
    WHERE e.published = TRUE AND ${active} AND ${condition}
      AND NOT EXISTS (SELECT 1 FROM retention_pass r WHERE r.pass_id = p.id AND r.erased_at IS NOT NULL) ORDER BY p.id${lock}`;
  if (code === null) return tx.run(`DELETE FROM pass_characters WHERE pass_id IN (${ids})`, params);
  return tx.run(`INSERT INTO pass_characters (pass_id, code) SELECT id, ? FROM (${ids}) AS owned WHERE TRUE
    ON CONFLICT (pass_id) DO UPDATE SET code = excluded.code`, [code, ...params]);
}

export async function savePassCharacter(passId: string, key: string, code: string | null): Promise<boolean> {
  if (!(await verifyAccessKey(passId, key))) return false;
  return getDb().transaction(async (tx) => {
    const lock = tx.dialect === "postgres" ? " FOR UPDATE OF p, a FOR SHARE OF e" : "";
    const valid = await tx.one(`SELECT p.id FROM passes p JOIN pass_access a ON a.pass_id = p.id JOIN events e ON e.id = p.event_id
      WHERE p.id = ? AND a.access_key = ? AND e.published = TRUE AND ${active}${lock}`, [passId, key]);
    if (!valid) return false;
    const changed = await project(tx, code, "p.id = ?", [passId]);
    // Quitar un personaje inexistente es idempotente. Guardarlo exige una fila.
    return code === null || changed === 1;
  });
}

/** Lo que es de esa cuenta: como en cuenta.ts, sus pases o los del correo que confirmó Pollar, y sin crear enlaces. */
async function onOwn<Result>(organizer: Organizer, work: (tx: Db, owned: string, params: SqlValue[]) => Promise<Result>): Promise<Result> {
  const person = await pollarPerson(organizer.publicKey);
  return getDb().transaction(async (tx) => {
    // Una inscripción que coincide con un cambio no debe volver a copiar la elección anterior.
    if (tx.dialect === "postgres") await tx.one("SELECT id FROM organizers WHERE id = ? FOR UPDATE", [organizer.id]);
    const known = person.kind === "confirmed" ? await new SqlRepo(tx).getPersonByEmail(person.email) : null;
    return work(tx, "(p.account = ? OR p.person_id = ?)", [organizer.publicKey, known?.id ?? null]);
  });
}

async function keep(tx: Db, organizer: Organizer, code: string | null, owned: string, params: SqlValue[]): Promise<void> {
  if (code === null) await tx.run("DELETE FROM account_characters WHERE organizer_id = ?", [organizer.id]);
  else await tx.run(`INSERT INTO account_characters (organizer_id, code) VALUES (?, ?)
    ON CONFLICT (organizer_id) DO UPDATE SET code = excluded.code`, [organizer.id, code]);
  await project(tx, code, owned, params);
}

export function saveAccountCharacter(organizer: Organizer, code: string | null): Promise<void> {
  return onOwn(organizer, (tx, owned, params) => keep(tx, organizer, code, owned, params));
}

/**
 * Lo armó en una credencial, con su cuenta abierta: queda también en la cuenta. Esto llega un rato después, así que copia lo que la credencial
 * tiene puesto ahora: si en el medio la vistió de nuevo, vale lo último. Falso si es de otra persona, y ahí no cambia nada.
 */
export function carryToAccount(organizer: Organizer, passId: string): Promise<boolean> {
  return onOwn(organizer, async (tx, owned, params) => {
    const own = await tx.one(`SELECT c.code FROM passes p LEFT JOIN pass_characters c ON c.pass_id = p.id WHERE p.id = ? AND ${active} AND ${owned}`, [passId, ...params]);
    if (own) await keep(tx, organizer, own.code ? String(own.code) : null, owned, params);
    return Boolean(own);
  });
}

/** Publicó su perfil con el que había armado en una credencial, sin entrar: desde ahora es también el de la cuenta. Si ya eligió uno ahí, manda ese. */
export async function settleCharacter(organizer: Organizer, code: string): Promise<void> {
  await getDb().run("INSERT INTO account_characters (organizer_id, code) VALUES (?, ?) ON CONFLICT (organizer_id) DO NOTHING", [organizer.id, code]);
}

/** Se inscribió con su cuenta: la credencial nueva sale con su personaje. */
export async function applyAccountCharacter(organizer: Organizer, passId: string): Promise<void> {
  if (!(await characterToInherit(organizer))) return;
  await onOwn(organizer, async (tx, owned, params) => {
    const code = await characterToInherit(organizer, tx);
    if (code) await project(tx, code, `${owned} AND p.id = ?`, [...params, passId]);
  });
}
