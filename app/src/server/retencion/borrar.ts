import { recordarEnLista } from "./listas.ts";
import { forgetBuyers } from "../cobros/comprador.ts";
import { forgetRecipient } from "../mailer.ts";
import { prepararSeparacion } from "../metricas-foto.ts";
import { randomUUID } from "node:crypto";
import type { Db } from "../base/index.ts";

/** El equipo, si ya no queda nadie más en él, se va con su nombre: lo escribieron ellos, y puede ser el de una persona. */
async function salirDelEquipo(tx: Db, passId: string): Promise<void> {
  const fila = await tx.one("DELETE FROM pass_teams WHERE pass_id = ? RETURNING team_id", [passId]);
  if (fila) await tx.run("DELETE FROM teams WHERE id = ? AND NOT EXISTS (SELECT 1 FROM pass_teams WHERE team_id = teams.id)", [String(fila.team_id)]);
}

/**
 * Las cuentas que la base sabe que son de quien tiene esa credencial: con la que se inscribió, y la que la muestra en su perfil público. A
 * quien vino por una lista, o se inscribió sin cuenta, solo se le puede reconocer la segunda.
 */
const SU_CUENTA = `(o.public_key = (SELECT account FROM passes WHERE id = ?)
  OR EXISTS (SELECT 1 FROM profiles f WHERE f.organizer_id = o.id AND f.content LIKE ?))`;
const deEsePase = (passId: string) => [passId, `%"passIds":[%"${passId}"%`];

/** Falso si no se sabe cuál es, y entonces un pedido no la va a vaciar: hay que decírselo (docs/attendee-data.md). */
export async function conoceSuCuenta(db: Db, passId: string): Promise<boolean> {
  return Boolean(await db.one(`SELECT 1 FROM organizers o WHERE ${SU_CUENTA}`, deEsePase(passId)));
}

/**
 * La cuenta es de la persona, no de un evento. Se vacía solo si ella lo pidió y no la usa para nada más: ni otra credencial que siga con su
 * nombre, ni un evento que organiza o coorganiza. Queda la clave pública, que es la que está en el registro de Stellar.
 */
async function vaciarCuentas(tx: Db, passId: string, personaId: string): Promise<void> {
  const libres = await tx.all(`SELECT o.id FROM organizers o WHERE ${SU_CUENTA}
    AND NOT EXISTS (SELECT 1 FROM events e WHERE e.organizer_id = o.id)
    AND NOT EXISTS (SELECT 1 FROM event_coorganizers c WHERE c.organizer_id = o.id)
    AND NOT EXISTS (SELECT 1 FROM passes p LEFT JOIN retention_pass r ON r.pass_id = p.id
      WHERE (p.account = o.public_key OR p.person_id = ?) AND p.id <> ? AND (r.erased_at IS NULL OR p.contact_consent))`, [...deEsePase(passId), personaId, passId]);
  for (const { id } of libres) {
    await tx.run("UPDATE organizers SET name = '' WHERE id = ?", [String(id)]);
    await tx.run("DELETE FROM account_characters WHERE organizer_id = ?", [String(id)]);
    // Como disableProfile: sin la fila, una pestaña abierta de antes podría volver a publicarlo.
    await tx.run("UPDATE profiles SET generation = ?, public_id = NULL, content = NULL WHERE organizer_id = ?", [randomUUID(), String(id)]);
  }
}

/** El llamador ya comprobó el aviso y el plazo, y tomó la foto en esta misma transacción. */
export async function borrarPase(tx: Db, passId: string, etapa: "dieta" | "datos" | "solicitud", ahora: string): Promise<void> {
  const lock = tx.dialect === "postgres" ? " FOR UPDATE" : ""; // SQLite: BEGIN IMMEDIATE
  const pase = await tx.one(`SELECT event_id, person_id, contact_consent FROM passes WHERE id = ?${lock}`, [passId]);
  if (!pase) throw new Error("No existe el pase a borrar");

  await tx.run("UPDATE passes SET diet = NULL WHERE id = ? AND diet IS NOT NULL", [passId]);
  await tx.run(
    `INSERT INTO retention_pass (pass_id, diet_at) VALUES (?, ?)
     ON CONFLICT (pass_id) DO UPDATE SET diet_at = excluded.diet_at WHERE retention_pass.diet_at IS NULL`,
    [passId, ahora],
  );
  if (etapa === "dieta") return;

  // La persona es global. Tomar su fila ANTES de contar los demás pases: en Postgres
  // la comprobación de la FK de una inscripción simultánea también toma esa fila.
  const personaId = String(pase.person_id);
  const persona = await tx.one(`SELECT name, email FROM persons WHERE id = ?${lock}`, [personaId]);
  if (!persona) throw new Error("No existe la persona del pase");
  const primera = await tx.run(
    "UPDATE retention_pass SET erased_at = ? WHERE pass_id = ? AND erased_at IS NULL",
    [ahora, passId],
  );
  // Puede haber elegido conservarlo después del plazo, mientras seguía en la comunidad.
  if (persona.name) await tx.run(
    "UPDATE retention_pass SET certificate_name = ? WHERE pass_id = ? AND keep_name AND certificate_name IS NULL",
    [String(persona.name), passId],
  );
  if (primera) {
    await recordarEnLista(tx, String(pase.event_id), String(persona.email));
    // El permiso histórico sigue sumando en el informe; erased_at corta el acceso.
    await tx.run("UPDATE stand_visits SET note = NULL, rating = NULL WHERE pass_id = ?", [passId]);
    await tx.run(
      `INSERT INTO route_display (pass_id, alias, hidden) VALUES (?, NULL, TRUE)
       ON CONFLICT (pass_id) DO UPDATE SET alias = NULL, hidden = TRUE`,
      [passId],
    );
    // Lo que compró en los stands queda vendido, sin nada que lo una a esta persona. El plazo de los datos es el mismo para todo el evento.
    await forgetBuyers(tx, String(pase.event_id), etapa === "datos" ? null : passId);
  }
  await tx.run("DELETE FROM pass_characters WHERE pass_id = ?", [passId]);
  await salirDelEquipo(tx, passId);
  if (etapa === "solicitud") {
    await vaciarCuentas(tx, passId, personaId);
    // Si el plazo venció antes del pedido, queda cumplido recién ahora: sin esto se volvería a procesar cada hora.
    await tx.run("UPDATE retention_pass SET erased_at = ? WHERE pass_id = ? AND erased_at < requested_at", [ahora, passId]);
  }
  await tx.run("DELETE FROM mail_recipients WHERE pass_id = ?", [passId]);
  if (pase.contact_consent && etapa !== "solicitud") return;
  if (etapa === "solicitud" && pase.contact_consent) {
    await tx.run("UPDATE passes SET contact_consent = FALSE, contact_consent_at = NULL WHERE id = ?", [passId]);
  }
  if (!primera && String(persona.email).startsWith("erased:") && !String(persona.email).includes("@")) return;

  const marca = `erased:${randomUUID()}`;
  if (await tx.one("SELECT 1 FROM passes WHERE person_id = ? AND id <> ? LIMIT 1", [personaId, passId])) {
    // No reutilizar el alta por correo: este sustituto no tiene buzón ni clave de búsqueda.
    const sustituto = randomUUID();
    await tx.run("INSERT INTO persons (id, name, email, email_key, created_at) VALUES (?, '', ?, NULL, ?)", [sustituto, marca, ahora]);
    await prepararSeparacion(tx, passId);
    await tx.run("UPDATE passes SET person_id = ? WHERE id = ?", [sustituto, passId]);
  } else {
    await forgetRecipient(tx, String(persona.email));
    // Conservar el id y las referencias de wallet_links y dev_accounts, no los datos de contacto.
    await tx.run("UPDATE persons SET name = '', email = ?, email_key = NULL WHERE id = ?", [marca, personaId]);
  }
}
