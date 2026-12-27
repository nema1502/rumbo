// El informe que quien organiza le pasa a quien auspicia: /informe/<enlace>, sin clave y sin cuenta. Muestra lo mismo
// que el del panel, que son números y nunca personas, y siempre al día. Hay uno por evento; cortarlo lo borra, y si se
// vuelve a compartir el enlace es otro. No se indexa (next.config.ts): lo abre quien lo recibió.
import { getDb } from "../base/index.ts";
import { isAccessKeyShaped, newAccessKey } from "../evento/acceso.ts";
import { getRepo, type EventRecord } from "../repo.ts";

export const reportPath = (token: string): string => `/informe/${token}`;

/** El enlace de ahora, o null si el informe no se comparte. */
export async function reportToken(eventId: string): Promise<string | null> {
  const row = await getDb().one("SELECT token FROM report_links WHERE event_id = ?", [eventId]);
  return row ? String(row.token) : null;
}

/** Empieza a compartir. Si ya se compartía, devuelve el mismo enlace: el que se mandó sigue abriendo. */
export async function shareReport(eventId: string): Promise<string> {
  await getDb().run("INSERT INTO report_links (event_id, token, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", [eventId, newAccessKey(), new Date().toISOString()]);
  const token = await reportToken(eventId);
  if (!token) throw new Error(`No pude guardar el enlace del informe del evento ${eventId}`);
  return token;
}

export async function stopSharingReport(eventId: string): Promise<void> {
  await getDb().run("DELETE FROM report_links WHERE event_id = ?", [eventId]);
}

/** El evento de ese enlace, o null: el enlace no existe, se cortó o no tiene la forma de uno. */
export async function eventOfReport(token: unknown): Promise<EventRecord | null> {
  if (!isAccessKeyShaped(token)) return null;
  const row = await getDb().one("SELECT event_id FROM report_links WHERE token = ?", [token]);
  return row ? await getRepo().getEventById(String(row.event_id)) : null;
}
