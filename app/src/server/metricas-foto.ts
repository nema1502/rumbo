import type { Db } from "./base/index.ts";
import { boliviaDay, metricFacts } from "./metricas.ts";

/**
 * Recuperación excepcional si se necesita volver al lector experimental d95f4a3b
 * (045 anterior, nunca publicada en main). No arrancarlo sobre una foto parcial:
 * toma MAX(day) como corte de TODAS las cifras. No mezclar versiones.
 *
 * 1. Detener web, tareas y escrituras. Respaldar la base y ensayar en una copia.
 *    Registrar getMetrics por períodos hasta el último día cerrado D:
 *    SELECT MAX(day) FROM metric_days WHERE metric = 'people'.
 * 2. En una sola transacción, con el código anterior y sin servir tráfico:
 *    CREATE TEMP TABLE saved_people AS SELECT day, metric, amount
 *      FROM metric_days WHERE metric = 'people';
 *    Si hay índice de sorteos anterior, vaciarlo y vaciar metric_days.
 *    Si la 045 es la nueva, reemplazar la tabla vaciada por las dos tablas
 *    de la 045 de d95f4a3b para el motor correspondiente, incluidos índices,
 *    permisos y RLS. No repetir ALTER de passes ni cambiar metric_returning.
 * 3. Con las tablas vacías, si D no es nulo, ejecutar la versión ANTERIOR de
 *    guardarDias(tx, Date.parse(D + "T04:00:00Z") + 86400000). El corte vacío
 *    reconstruye todos los agregados y el índice desde los hechos hasta D.
 *    Descartar SOLO las personas recalculadas (ya se separaron identidades):
 *    DELETE FROM metric_days WHERE metric = 'people';
 *    INSERT INTO metric_days (day, metric, amount)
 *      SELECT day, metric, amount FROM saved_people;
 *    DROP TABLE saved_people;
 * 4. Comparar por día y período con el registro del paso 1, incluidos sorteos
 *    distintos y días sin personas. Ante diferencias o fallos, revertir y
 *    mantener el lector nuevo. Solo confirmar y habilitar el anterior tras
 *    verificar la paridad. Nunca recuperar personas desde datos borrados.
 */

/** #40: dentro de la transacción y antes de separar identidades. Nunca se reescribe un día cerrado. */
export async function guardarDias(tx: Db, nowMs: number): Promise<void> {
  const yesterday = boliviaDay(nowMs - 86400000);
  // Solo cambia el recuento de personas al separar identidades. El resto sigue en vivo.
  await tx.run(`${metricFacts(tx, true)}
    INSERT INTO metric_days (day, metric, amount)
    SELECT day, 'people', COUNT(*) FROM dated WHERE metric = 'people'
      AND day > COALESCE((SELECT MAX(day) FROM metric_days WHERE metric = 'people'), '') AND day <= ?
    GROUP BY day ON CONFLICT (day, metric) DO NOTHING`, [yesterday]);
  // El último día, aunque esté vacío, marca hasta dónde llega la foto.
  await tx.run(`INSERT INTO metric_days (day, metric, amount) VALUES (?, 'people', 0)
    ON CONFLICT (day, metric) DO NOTHING`, [yesterday]);

  // Una persona ya contada no vuelve a ser nueva si su primer pase cambia de dueño.
  // Dejamos un bit en sus pases, también los de hoy o futuros, sin guardar el vínculo.
  const created = tx.dialect === "sqlite" ? "datetime(created_at)" : "created_at";
  const midnight = tx.dialect === "sqlite" ? "datetime(?)" : "?";
  await tx.run(`${metricFacts(tx, true)}
    UPDATE passes SET metric_returning = TRUE WHERE NOT metric_returning AND person_id IN (
      SELECT person_id FROM valid WHERE ${created} < ${midnight}
      UNION SELECT person_id FROM passes WHERE metric_returning
    )`, [new Date(`${boliviaDay(nowMs)}T04:00:00Z`).toISOString()]);
}

/** #40: después de guardarDias, justo antes de cambiar el person_id de este pase.
 * La unidad de la foto es el día boliviano, no el instante. Si ese día queda
 * una inscripción válida, contar ahí a la persona aunque el pase borrado sea
 * anterior y su evento deje de contar. No guardar un vínculo entre pases. */
export async function prepararSeparacion(tx: Db, passId: string): Promise<void> {
  const day = tx.dialect === "sqlite" ? "date(v.created_at, '-4 hours')"
    : "CAST(v.created_at AT TIME ZONE 'America/La_Paz' AS date)";
  const first = await tx.one(`${metricFacts(tx, true)}
    SELECT v.id FROM valid v JOIN valid target ON target.person_id = v.person_id
    WHERE target.id = ? ORDER BY ${day}, CASE WHEN v.id = target.id THEN 1 ELSE 0 END LIMIT 1`, [passId]);
  if (!first) return;
  if (first.id === passId) {
    await tx.run(`UPDATE passes SET metric_returning = TRUE WHERE NOT metric_returning
      AND person_id = (SELECT person_id FROM passes WHERE id = ?) AND id <> ?`, [passId, passId]);
  } else {
    await tx.run("UPDATE passes SET metric_returning = TRUE WHERE NOT metric_returning AND id = ?", [passId]);
  }
}
