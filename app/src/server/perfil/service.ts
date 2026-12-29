// La sesión elige la cuenta. Solo se guardan el texto elegido y las selecciones;
// para mostrarlas se vuelve a comprobar de quién son y si todavía son públicas.
import { randomUUID } from "node:crypto";
import { characterOf, decodeCharacter, encodeCharacter } from "../../components/scene/person/look.ts";
import type { ProfileEditor, ProfileInput, PublicProfile } from "../../lib/perfil.ts";
import { getDb } from "../base/index.ts";
import { myCredentials, shownAs } from "../cuenta.ts";
import { eventIslands } from "../evento/tapa.ts";
import { settleCharacter } from "../personaje.ts";
import type { Organizer, Repo } from "../repo.ts";
import { cleanLine } from "../stands.ts";
import { chosenCharacter, eligible, project } from "./evidence.ts";

function line(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !/[\p{Cc}\p{Zl}\p{Zp}]|\S@\S/u.test(value);
}

function ids(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 500 && new Set(value).size === value.length
    && value.every((id) => line(id, 128) && id.length > 0);
}

/**
 * Un correo o un enlace, escrito de cualquier manera, también un dominio suelto. "Dev de Next.js", "ASP.NET" y "@luna en X" no lo son. Las
 * terminaciones que también son palabras (.me, .es) no están: hay quien no deja espacio después de un punto.
 */
const CONTACT = /\S@\S|:\/\/|www\.|[^\s.]\.[a-z]{2,}\/|[^\s.](?<!\basp)\.(?:com|net|org|xyz|io|app|dev|info|site|online|link|shop|bo)(?![\p{L}\p{N}])/iu;
/** Algo que se lea: un nombre hecho solo de tildes o de puntos no dice quién es. */
const LEGIBLE = /[\p{L}\p{N}\p{Extended_Pictographic}\p{Emoji_Presentation}]/u;

/** Lo que queda de un texto sin lo que no se ve: un nombre hecho de espacios invisibles queda vacío, y uno dado vuelta se endereza. Null si lleva un contacto. */
function readable(value: string, max: number): string | null {
  const text = cleanLine(value.normalize("NFKC"), max);
  return CONTACT.test(text) ? null : text;
}
const readableName = (value: string): string | null => {
  const name = readable(value, 60);
  return name && LEGIBLE.test(name) ? name : null;
};

function parse(value: unknown): ProfileInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 5) return null;
  const { name, bio, community, passIds, eventIds } = value as Record<string, unknown>;
  if (!line(name, 60) || !line(bio, 140) || !line(community, 80) || !ids(passIds) || !ids(eventIds)) return null;
  const shown = { name: readableName(name), bio: readable(bio, 140), community: readable(community, 80) };
  if (!shown.name || shown.bio === null || shown.community === null) return null;
  return { name: shown.name, bio: shown.bio, community: shown.community, passIds, eventIds };
}

/** Lo guardado: lo que escribió y marcó, y el personaje que le toca por el nombre de sus credenciales. */
function unpack(content: unknown): { input: ProfileInput; named?: string } | null {
  const { named, ...rest } = JSON.parse(String(content));
  const input = parse(rest);
  return input && { input, ...(decodeCharacter(named) && { named }) };
}

/** La misma persona que se ve en Mi cuenta. */
const shownNow = async (repo: Repo, organizer: Organizer) => shownAs(organizer, (await myCredentials(repo, organizer)).credentials);

const href = (id: string) => `/perfil/${id}`;
const selected = (ids: string[], options: { id: string }[]) => {
  const available = new Set(options.map(({ id }) => id));
  return ids.filter((id) => available.has(id));
};

export async function readEditor(repo: Repo, organizer: Organizer): Promise<ProfileEditor | null> {
  try {
    const row = await getDb().one("SELECT generation, public_id, content FROM profiles WHERE organizer_id = ?", [organizer.id]);
    const input = row?.public_id ? unpack(row.content)?.input : null;
    if (row?.public_id && !input) return null;
    const { passes, events, isPartial } = await eligible(repo, organizer);
    // Falta alguno y no se sabe cuál: guardar lo que se ve borraría la insignia que falta
    if (isPartial) return null;
    const passIds = selected(input?.passIds ?? [], passes);
    const [islands, person] = await Promise.all([eventIslands(passes.map(({ event }) => event)), shownNow(repo, organizer)]);
    // Publicado, el que se ve en su página. Todavía no, el de Mi cuenta: con ese se va a publicar
    const { character } = input ? await chosenCharacter(organizer, passes.filter(({ id }) => passIds.includes(id))) : person;
    return {
      enabled: !!input,
      activation: String(row?.generation ?? "new"),
      href: input && row ? href(String(row.public_id)) : null,
      // Viene escrito, para tipear una cosa menos: se publica recién cuando dice que sí
      name: input?.name ?? readableName(person.name) ?? "",
      bio: input?.bio ?? "",
      community: input?.community ?? "",
      holder: person.name,
      ...(character && { character }),
      passIds,
      eventIds: selected(input?.eventIds ?? [], events),
      passes: passes.map(({ id, event }) => {
        const island = islands.get(event.id);
        return { id, name: event.name, ...(island && { island: { look: island.look, places: island.places } }) };
      }),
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
  const current = await db.one("SELECT public_id, generation FROM profiles WHERE organizer_id = ?", [organizer.id]);
  // Una edición desde una pestaña anterior a la baja no es un nuevo consentimiento.
  const generation = String(current?.generation ?? "new");
  const version = current?.public_id ? href(String(current.public_id)) : generation;
  if (expected !== undefined && expected !== version) return null;
  const { passes, events, isPartial } = await eligible(repo, organizer, input.passIds.length > 0);
  if (selected(input.passIds, passes).length !== input.passIds.length) {
    // No es que esté mal lo que marcó: Pollar no contestó, y no se sabe si es suyo
    if (isPartial) throw new Error("unavailable");
    return null;
  }
  if (selected(input.eventIds, events).length !== input.eventIds.length) return null;

  // Se publica a quien vio mientras lo armaba: sin personaje, con un nombre público más corto su página dibujaría a otra persona
  const person = await shownNow(repo, organizer);
  const content = JSON.stringify({ ...input, named: encodeCharacter(characterOf(person.name)) });
  // Si se apagó mientras comprobábamos los permisos, una edición pendiente no
  // puede revivirlo. Dos altas simultáneas comparten un único enlace.
  const saved = current?.public_id
    ? await db.one("UPDATE profiles SET content = ? WHERE organizer_id = ? AND public_id = ? RETURNING public_id",
      [content, organizer.id, String(current.public_id)])
    : await db.one(`INSERT INTO profiles (organizer_id, generation, public_id, content) VALUES (?, ?, ?, ?)
        ON CONFLICT (organizer_id) DO UPDATE SET content = excluded.content,
          public_id = COALESCE(profiles.public_id, excluded.public_id)
        WHERE profiles.generation = excluded.generation RETURNING public_id`,
      [organizer.id, generation, randomUUID(), content]);
  if (!saved) return null;
  if (!current?.public_id && person.character) await settleCharacter(organizer, person.character);
  return href(String(saved.public_id));
}

export async function disableProfile(_repo: Repo, organizer: Organizer): Promise<string> {
  const activation = randomUUID();
  await getDb().run(`INSERT INTO profiles (organizer_id, generation) VALUES (?, ?)
    ON CONFLICT (organizer_id) DO UPDATE SET generation = excluded.generation, public_id = NULL, content = NULL`,
    [organizer.id, activation]);
  return activation;
}

/** Lo apaga el equipo con la dirección que le denunciaron, sin saber de quién es (scripts/perfil-apagar.mjs). Falso si ahí no hay ninguno. */
export async function disableByAddress(id: string): Promise<boolean> {
  const row = await getDb().one("UPDATE profiles SET generation = ?, public_id = NULL, content = NULL WHERE public_id = ? RETURNING organizer_id", [randomUUID(), id]);
  return Boolean(row);
}

export async function readPublic(repo: Repo, id: string): Promise<PublicProfile | null> {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  try {
    const db = getDb();
    const row = await db.one("SELECT organizer_id, content FROM profiles WHERE public_id = ?", [id]);
    if (!row) return null;
    const content = unpack(row.content);
    if (!content) return null;
    const organizer = await repo.getOrganizerById(String(row.organizer_id));
    if (!organizer) return null;
    const { input, named } = content;
    const profile = { ...(named && { character: named }), ...(await project(repo, organizer, input)) };
    // No entregar la versión anterior si la persona retiró su permiso durante la lectura.
    const active = await db.one("SELECT 1 FROM profiles WHERE public_id = ? AND content = ?", [id, String(row.content)]);
    return active ? profile : null;
  } catch {
    return null;
  }
}
