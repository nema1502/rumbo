// La sesión elige la cuenta. Solo se guardan el texto elegido y las selecciones;
// para mostrarlas se vuelve a comprobar de quién son y si todavía son públicas.
import { randomUUID } from "node:crypto";
import type { ProfileEditor, ProfileInput, PublicProfile } from "../../lib/perfil.ts";
import { getDb } from "../base/index.ts";
import type { Organizer, Repo } from "../repo.ts";
import { eligible, project } from "./evidence.ts";

function line(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !/[\p{Cc}\p{Zl}\p{Zp}]|\S@\S/u.test(value);
}

function ids(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 500 && new Set(value).size === value.length
    && value.every((id) => line(id, 128) && id.length > 0);
}

function parse(value: unknown): ProfileInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 5) return null;
  const { name, bio, community, passIds, eventIds } = value as Record<string, unknown>;
  if (!line(name, 60) || !name.trim() || !line(bio, 140) || !line(community, 80) || !ids(passIds) || !ids(eventIds)) return null;
  return { name: name.trim(), bio: bio.trim(), community: community.trim(), passIds, eventIds };
}

const href = (id: string) => `/perfil/${id}`;
const selected = (ids: string[], options: { id: string }[]) => {
  const available = new Set(options.map(({ id }) => id));
  return ids.filter((id) => available.has(id));
};

export async function readEditor(repo: Repo, organizer: Organizer): Promise<ProfileEditor | null> {
  try {
    const row = await getDb().one("SELECT public_id, content FROM profiles WHERE organizer_id = ?", [organizer.id]);
    const input = row ? parse(JSON.parse(String(row.content))) : null;
    if (row && !input) return null;
    const { passes, events } = await eligible(repo, organizer);
    return {
      enabled: !!row,
      href: row ? href(String(row.public_id)) : null,
      name: input?.name ?? "",
      bio: input?.bio ?? "",
      community: input?.community ?? "",
      passIds: selected(input?.passIds ?? [], passes),
      eventIds: selected(input?.eventIds ?? [], events),
      passes: passes.map(({ id, event }) => ({ id, name: event.name })),
      events: events.map(({ id, name }) => ({ id, name })),
    };
  } catch {
    return null;
  }
}

export async function saveProfile(repo: Repo, organizer: Organizer, value: unknown, expected?: string | null): Promise<string | null> {
  const input = parse(value);
  if (!input) return null;
  const db = getDb();
  const current = await db.one("SELECT public_id FROM profiles WHERE organizer_id = ?", [organizer.id]);
  // Una edición desde una pestaña anterior a la baja no es un nuevo consentimiento.
  if (expected !== undefined && expected !== (current ? href(String(current.public_id)) : "new")) return null;
  const { passes, events } = await eligible(repo, organizer, input.passIds.length > 0);
  if (selected(input.passIds, passes).length !== input.passIds.length) return null;
  if (selected(input.eventIds, events).length !== input.eventIds.length) return null;

  // Si se apagó mientras comprobábamos los permisos, una edición pendiente no
  // puede revivirlo. Dos altas simultáneas comparten un único enlace.
  const content = JSON.stringify(input);
  const saved = current
    ? await db.one("UPDATE profiles SET content = ? WHERE organizer_id = ? AND public_id = ? RETURNING public_id",
      [content, organizer.id, String(current.public_id)])
    : await db.one(`INSERT INTO profiles (organizer_id, public_id, content) VALUES (?, ?, ?)
        ON CONFLICT (organizer_id) DO UPDATE SET content = excluded.content RETURNING public_id`,
      [organizer.id, randomUUID(), content]);
  return saved ? href(String(saved.public_id)) : null;
}

export async function disableProfile(_repo: Repo, organizer: Organizer): Promise<void> {
  await getDb().run("DELETE FROM profiles WHERE organizer_id = ?", [organizer.id]);
}

export async function readPublic(repo: Repo, id: string): Promise<PublicProfile | null> {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  try {
    const db = getDb();
    const row = await db.one("SELECT organizer_id, content FROM profiles WHERE public_id = ?", [id]);
    if (!row) return null;
    const input = parse(JSON.parse(String(row.content)));
    if (!input) return null;
    const organizer = await repo.getOrganizerById(String(row.organizer_id));
    if (!organizer) return null;
    const profile = await project(repo, organizer, input);
    // No entregar la versión anterior si la persona retiró su permiso durante la lectura.
    const active = await db.one("SELECT 1 FROM profiles WHERE public_id = ? AND content = ?", [id, String(row.content)]);
    return active ? profile : null;
  } catch {
    return null;
  }
}
