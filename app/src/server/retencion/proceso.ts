import { getDb, type Db } from "../base/index.ts";
import { stationCodesExpireAt } from "../../lib/station-code.ts";
import { avisarRetencion } from "./aviso.ts";
import { borrarPase } from "./borrar.ts";
import { retentionInstalled } from "./schema.ts";
import { guardarDias } from "../metricas-foto.ts";

const dia = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
type Etapa = "dieta" | "datos" | "solicitud";
type Opciones = { ahora?: number; simular?: boolean; enviar?: typeof avisarRetencion; db?: Db };
const habilitado = () => process.env.RUMBO_RETENTION === "enabled";
const bloqueo = (db: Db) => db.dialect === "postgres" ? " FOR UPDATE" : "";

// Operación local del responsable, después de comprobar el pedido. Un id público no autentica a nadie.
export async function registrarPedido(eventId: string, passId: string, accion: "solicitud" | "conservar" | "ocultar", ahora = Date.now()) {
  if (!habilitado()) throw new Error("Retención apagada");
  if (!["solicitud", "conservar", "ocultar"].includes(accion)) throw new Error("Acción no válida");
  await getDb().transaction(async tx => {
    const pase = await tx.one("SELECT id FROM passes WHERE event_id = ? AND id = ?" + bloqueo(tx), [eventId, passId]);
    if (!pase) throw new Error("El pase no corresponde al evento");
    if (accion === "solicitud") {
      await tx.run(`INSERT INTO retention_pass (pass_id, requested_at) VALUES (?, ?)
        ON CONFLICT (pass_id) DO UPDATE SET requested_at = excluded.requested_at WHERE retention_pass.requested_at IS NULL`,
        [passId, iso(ahora)]);
    } else {
      const conservar = accion === "conservar";
      const actual = await tx.one(`SELECT r.erased_at, r.certificate_name, pe.name
        FROM passes p JOIN persons pe ON pe.id = p.person_id
        LEFT JOIN retention_pass r ON r.pass_id = p.id WHERE p.id = ?`, [passId]);
      const nombre = conservar && actual?.erased_at ? actual.certificate_name || actual.name : null;
      if (conservar && actual?.erased_at && !nombre) throw new Error("El nombre ya fue borrado");
      await tx.run(`INSERT INTO retention_pass (pass_id, keep_name, certificate_name) VALUES (?, ?, ?)
        ON CONFLICT (pass_id) DO UPDATE SET keep_name = excluded.keep_name, certificate_name = excluded.certificate_name`,
        [passId, conservar, nombre ? String(nombre) : null]);
    }
  });
}

async function plan(db: Db, id: string, ahora: number, lock = false) {
  const evento = await db.one("SELECT starts_at, ends_at, organizer_id FROM events WHERE id = ?" + (lock ? bloqueo(db) : ""), [id]);
  if (!evento) throw new Error("Evento inexistente");
  const fin = evento.ends_at ? Date.parse(String(evento.ends_at)) :
    stationCodesExpireAt({ startsAt: String(evento.starts_at), endsAt: null });
  const grupos = new Map<string, { etapa: Etapa; plazo: number; pases: string[] }>();
  const dieta = fin + 7 * dia, datos = fin + 90 * dia;
  const titular = String(evento.organizer_id ?? "");
  const avisada = Number.isFinite(dieta) && ahora >= dieta && await db.one(
    "SELECT 1 FROM retention_notices WHERE event_id = ? AND phase = 'dieta' AND due_at = ? AND owner_id = ? AND sent_at IS NOT NULL",
    [id, iso(dieta), titular],
  );
  function agregar(etapa: Etapa, plazo: number, pase: string) {
    const clave = etapa + iso(plazo);
    if (!grupos.has(clave)) grupos.set(clave, { etapa, plazo, pases: [] });
    grupos.get(clave)!.pases.push(pase);
  }
  {
    const filas = await db.all(`SELECT p.id, p.contact_consent, p.diet, r.requested_at, r.erased_at, r.diet_at
      FROM passes p LEFT JOIN retention_pass r ON r.pass_id = p.id WHERE p.event_id = ? ORDER BY p.id` +
      (lock && db.dialect === "postgres" ? " FOR UPDATE OF p" : ""), [id]);
    for (const p of filas) {
      // Uno que llega después del plazo todavía tiene qué hacer: el contacto de la comunidad, y la cuenta.
      const pedido = p.requested_at && (!p.erased_at || p.contact_consent || Date.parse(String(p.erased_at)) < Date.parse(String(p.requested_at)));
      if (!pedido && (!Number.isFinite(fin) || fin > ahora)) continue;
      const completo = !p.erased_at && ahora >= datos - dia;
      // Un nuevo aviso de datos o solicitud no invalida el aviso previo de dieta.
      if (!p.diet_at && p.diet !== null && ahora >= dieta - dia && (avisada || (!pedido && !completo))) {
        agregar("dieta", dieta, String(p.id));
      }
      if (pedido) agregar("solicitud", Date.parse(String(p.requested_at)) + dia, String(p.id));
      else if (completo) agregar("datos", datos, String(p.id));
    }
  }
  return { titular, grupos };
}

export async function procesarEvento(id: string, opciones: Opciones = {}) {
  const resultado = { estado: "apagado", avisoFallido: false, dieta: 0, datos: 0, solicitud: 0, avisos: 0, borrados: 0 };
  if (!opciones.simular && !habilitado()) return resultado;
  const db = opciones.db ?? getDb();
  if (!await retentionInstalled(db)) throw new Error("Falta la migración 046");
  const ahora = opciones.ahora ?? Date.now();
  const { titular, grupos } = await plan(db, id, ahora);
  resultado.estado = opciones.simular ? "simulación" : "activo";
  for (const { etapa, plazo, pases } of grupos.values()) {
    resultado[etapa] += pases.length;
    if (opciones.simular) continue;
    if (!titular && !opciones.enviar) {
      resultado.avisoFallido = true;
      continue;
    }
    // Reservar el envío sin mantener una conexión ocupada mientras responde el proveedor.
    const params = [id, etapa, iso(plazo), titular, iso(ahora)];
    const reservado = await db.run(`INSERT INTO retention_notices (event_id, phase, due_at, owner_id, claimed_at)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT (event_id, phase, due_at, owner_id) DO UPDATE SET claimed_at = excluded.claimed_at
      WHERE retention_notices.sent_at IS NULL AND retention_notices.claimed_at < ?`, [...params, iso(ahora - 3600000)]);
    if (!reservado) continue;
    const enviado = await (opciones.enviar ?? avisarRetencion)(id, etapa, iso(Math.max(plazo, ahora + dia)), titular);
    const condicion = "event_id = ? AND phase = ? AND due_at = ? AND owner_id = ? AND claimed_at = ? AND sent_at IS NULL";
    if (enviado === true) {
      const enviadoEn = opciones.ahora ?? Date.now();
      resultado.avisos += await db.run("UPDATE retention_notices SET sent_at = ? WHERE " + condicion, [iso(enviadoEn), ...params]);
    } else {
      resultado.avisoFallido = true;
      await db.run("DELETE FROM retention_notices WHERE " + condicion, params);
    }
  }
  if (opciones.simular || !grupos.size) return resultado;
  await db.transaction(async tx => {
    const actual = await plan(tx, id, ahora, true);
    if (actual.titular !== titular || !habilitado()) return;
    const autorizados = new Map<string, Etapa>();
    for (const [clave, { etapa, plazo, pases }] of actual.grupos) {
      if (!grupos.has(clave) || plazo > ahora) continue;
      const aviso = await tx.one(`SELECT sent_at FROM retention_notices WHERE event_id = ? AND phase = ?
        AND due_at = ? AND owner_id = ?`, [id, etapa, iso(plazo), titular]);
      if (!aviso?.sent_at || !(Date.parse(String(aviso.sent_at)) + dia <= ahora)) continue;
      // Datos y solicitud ya incluyen dieta. No borrar ni contar dos veces el mismo pase.
      for (const pase of pases) {
        if (etapa !== "dieta" || !autorizados.has(pase)) autorizados.set(pase, etapa);
      }
    }
    // La primera escritura de borrado requiere la foto. Sin 038/045 falla toda la transacción.
    if (!autorizados.size) return;
    await guardarDias(tx, ahora);
    for (const [pase, etapa] of autorizados) await borrarPase(tx, pase, etapa, iso(ahora));
    resultado.borrados = autorizados.size;
  });
  return resultado;
}
