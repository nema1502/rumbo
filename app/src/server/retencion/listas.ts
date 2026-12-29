import { createHmac } from "node:crypto";
import type { Db } from "../base/index.ts";
import { findEventQrKeys, getEventQrKeys } from "../qr-keys.ts";
import { emailKey } from "../repo/correos.ts";
import { retentionInstalled } from "./schema.ts";

function tag(root: Uint8Array, key: string): string {
  return createHmac("sha256", root).update("rumbo.retencion.lista.v1\0").update(key).digest("hex");
}

export async function recordarEnLista(tx: Db, eventId: string, email: string): Promise<void> {
  const { credentialRoot } = await getEventQrKeys(eventId, tx);
  await tx.run("INSERT INTO retention_list_tags (event_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING",
    [eventId, tag(credentialRoot, emailKey(email))]);
}

// La vista previa no crea llaves. Si ya hay marcas, no reemplazar una raíz perdida.
export async function repetidosEnLista(db: Db, eventId: string, emails: readonly string[]): Promise<Set<string>> {
  const result = new Set<string>();
  if (!await retentionInstalled(db)) return result;
  if (emails.length === 1) {
    const keys = await findEventQrKeys(eventId, db);
    if (keys) {
      const key = emailKey(emails[0]);
      if (await db.one("SELECT 1 FROM retention_list_tags WHERE event_id = ? AND tag = ?", [eventId, tag(keys.credentialRoot, key)])) result.add(key);
      return result;
    }
  }
  const rows = await db.all("SELECT tag FROM retention_list_tags WHERE event_id = ?", [eventId]);
  if (!rows.length) return result;
  const keys = await findEventQrKeys(eventId, db);
  if (!keys) throw new Error("Faltan las llaves del evento");
  const tags = new Set(rows.map(row => String(row.tag)));
  for (const email of emails) {
    const key = emailKey(email);
    if (tags.has(tag(keys.credentialRoot, key))) result.add(key);
  }
  return result;
}
