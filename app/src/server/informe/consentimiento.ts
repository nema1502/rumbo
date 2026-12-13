// Antes de filtrar por optIn: ninguna respuesta puede tapar otra para el mismo evento.
export function validateUniqueEventSlugs(entries: unknown[]): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || !("slug" in entry) || typeof entry.slug !== "string") continue;
    if (seen.has(entry.slug)) throw new Error(`El evento ${entry.slug} aparece más de una vez en la lista.`);
    seen.add(entry.slug);
  }
}
