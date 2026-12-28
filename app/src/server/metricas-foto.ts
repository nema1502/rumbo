import type { Db } from "./base/index.ts";
import { boliviaDay, metricFacts } from "./metricas.ts";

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
 * Si la primera inscripción sigue en vivo, solo su lado de la separación cuenta
 * como persona nueva. En un empate se prefiere la identidad que se conserva. */
export async function prepararSeparacion(tx: Db, passId: string): Promise<void> {
  const first = await tx.one(`${metricFacts(tx, true)}
    SELECT v.id FROM valid v JOIN valid target ON target.person_id = v.person_id
    WHERE target.id = ? ORDER BY v.created_at, CASE WHEN v.id = target.id THEN 1 ELSE 0 END LIMIT 1`, [passId]);
  if (!first) return;
  if (first.id === passId) {
    await tx.run(`UPDATE passes SET metric_returning = TRUE WHERE NOT metric_returning
      AND person_id = (SELECT person_id FROM passes WHERE id = ?) AND id <> ?`, [passId, passId]);
  } else {
    await tx.run("UPDATE passes SET metric_returning = TRUE WHERE NOT metric_returning AND id = ?", [passId]);
  }
}
