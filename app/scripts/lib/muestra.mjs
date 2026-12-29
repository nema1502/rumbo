// Los eventos de muestra que ya estaban en una base: retomarlos, y que no sumen en las cifras del equipo (/metricas).

/**
 * Para seguir con una muestra desde donde quedó. La saca de las cifras del equipo, si se reconoce. Si alguien le cambió el nombre o los
 * textos ya no se reconoce: sirve igual, y solo se avisa. Con una cuenta dueña es un evento de verdad que tomó esa dirección, y no se toca.
 */
export async function resumeOwnSample(repo, event, proof, warn = console.warn) {
  if (event.organizerId !== null) throw new Error(`/e/${event.slug} is another event, made with somebody's account. It was not changed`);
  if (await repo.resumeSample(event.id, proof)) return;
  warn(`Notice    Somebody changed the name or the text of /e/${event.slug}. It works the same, and it counts in the team metrics. To take it out: node scripts/metricas-muestras.mjs`);
}

/** Los eventos que suman, con lo que hace falta para reconocerlos y si los hizo alguien con su cuenta. */
export function listCounted(db) {
  return db.all(`SELECT e.id, e.slug, e.name, e.published, e.created_at, e.starts_at, e.ends_at, e.organizer_id IS NOT NULL AS owned,
      (SELECT COUNT(*) FROM passes p WHERE p.event_id = e.id) AS passes
    FROM events e WHERE e.counts_in_metrics ORDER BY e.created_at, e.slug`);
}

/** Los saca, con lo que ya se había contado en sus páginas. Entra todo junto o nada. Devuelve cuántos sacó. */
export function leaveOut(db, ids) {
  return db.transaction(async (tx) => {
    let changed = 0;
    for (const id of ids) {
      changed += await tx.run("UPDATE events SET counts_in_metrics = FALSE WHERE id = ? AND counts_in_metrics", [id]);
      await tx.run("DELETE FROM metric_counts WHERE event_id = ?", [id]);
    }
    return changed;
  });
}
