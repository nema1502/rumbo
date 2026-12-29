import { decodeCharacter } from "../components/scene/person/look.ts";
import { getDb, type Db, type SqlValue } from "./base/index.ts";
import { verifyAccessKey } from "./evento/acceso.ts";
import { pollarPerson } from "./pollar-persona.ts";
import { SqlRepo, type Organizer } from "./repo.ts";

// Mientras falta la 054 se sigue dibujando por nombre. Los demás errores no se ocultan.
async function characters(sql: string, id: string): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  try {
    for (const row of await getDb().all(sql, [id])) {
      if (decodeCharacter(row.code)) result.set(String(row.id), String(row.code));
    }
  } catch (error) {
    if (!/no such table: (account|pass)_characters|relation "(account|pass)_characters" does not exist/.test(String(error))) throw error;
  }
  return result;
}

export async function accountCharacter(organizerId: string): Promise<string | null> {
  return (await characters("SELECT organizer_id AS id, code FROM account_characters WHERE organizer_id = ?", organizerId)).get(organizerId) ?? null;
}

export async function passCharacter(passId: string): Promise<string | null> {
  return (await characters("SELECT pass_id AS id, code FROM pass_characters WHERE pass_id = ?", passId)).get(passId) ?? null;
}

const active = "p.status <> 'pending' AND p.revoked_at IS NULL";
export function eventCharacters(eventId: string): Promise<Map<string, string>> {
  return characters(`SELECT p.id, c.code FROM passes p JOIN pass_characters c ON c.pass_id = p.id WHERE p.event_id = ? AND ${active}`, eventId);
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

// Como en cuenta.ts, sin crear enlaces: solo la cuenta del pase o el correo que confirmó Pollar.
async function save(organizer: Organizer, code: string | null, passId?: string): Promise<void> {
  const person = await pollarPerson(organizer.publicKey);
  await getDb().transaction(async (tx) => {
    // Una inscripción que coincide con un cambio no debe volver a copiar la elección anterior.
    if (tx.dialect === "postgres") await tx.one("SELECT id FROM organizers WHERE id = ? FOR UPDATE", [organizer.id]);
    const known = person.kind === "confirmed" ? await new SqlRepo(tx).getPersonByEmail(person.email) : null;
    const params = [organizer.publicKey, known?.id ?? null];
    const owned = "(p.account = ? OR p.person_id = ?)";
    if (passId !== undefined) {
      const row = await tx.one("SELECT code FROM account_characters WHERE organizer_id = ?", [organizer.id]);
      if (row && decodeCharacter(row.code)) await project(tx, String(row.code), `${owned} AND p.id = ?`, [...params, passId]);
      return;
    }
    if (code === null) await tx.run("DELETE FROM account_characters WHERE organizer_id = ?", [organizer.id]);
    else await tx.run(`INSERT INTO account_characters (organizer_id, code) VALUES (?, ?)
      ON CONFLICT (organizer_id) DO UPDATE SET code = excluded.code`, [organizer.id, code]);
    await project(tx, code, owned, params);
  });
}

export function saveAccountCharacter(organizer: Organizer, code: string | null): Promise<void> {
  return save(organizer, code);
}

export function applyAccountCharacter(organizer: Organizer, passId: string): Promise<void> {
  return save(organizer, null, passId);
}
