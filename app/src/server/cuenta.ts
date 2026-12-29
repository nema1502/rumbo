// Mi cuenta (/cuenta): lo que es de quien entró, sea quien asiste, quien organiza o las dos cosas. Sus credenciales
// son las de la persona con el correo que Pollar confirma, más las que están a nombre de su cuenta de Stellar. Nunca
// las de la persona que tiene ligada esa cuenta (wallet_links): la liga pudo nacer de un correo escrito a mano.
import { shelve } from "../components/album/shelf.ts";
import { getOrCreateAccessKey } from "./evento/acceso.ts";
import { claimAccountGrants, listCoorganizedEventIds } from "./coorganizar.ts";
import { accountCharacter, charactersOf } from "./personaje.ts";
import { pollarPerson, type PollarPerson } from "./pollar-persona.ts";
import type { EventRecord, Organizer, Pass, Repo } from "./repo.ts";

export interface MyCredential {
  passId: string;
  event: EventRecord;
  /** El nombre que lleva la credencial. */
  holder: string;
  /** Cuándo la leyó la puerta. Null si todavía no entró. */
  arrivedAt: string | null;
  /** La página de la credencial, con su clave. */
  href: string;
  /** El personaje que armó para ella, si armó uno. */
  character?: string;
}

export interface MyCredentials {
  /** Quién es, según Pollar. Si no lo confirma, faltan las credenciales que solo se encuentran por el correo. */
  person: PollarPerson;
  credentials: MyCredential[];
}

/** El enlace a una credencial adentro de la app. */
export function credentialHref(passId: string, accessKey: string): string {
  return `/p/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}`;
}

const isUsable = (pass: Pass): boolean => pass.status !== "pending" && !pass.revokedAt;

/** Las credenciales de esa cuenta: emitidas, sin dar de baja y de eventos publicados. Primero las de los eventos más nuevos. */
export async function myCredentials(repo: Repo, organizer: Organizer): Promise<MyCredentials> {
  const person = await pollarPerson(organizer.publicKey);
  const known = person.kind === "confirmed" ? await repo.getPersonByEmail(person.email) : null;
  const passes = (await repo.listPassesOf({ personId: known?.id ?? null, account: organizer.publicKey })).filter(isUsable);
  const characters = await charactersOf(passes.map(({ id }) => id));
  const found = await Promise.all(
    passes.map(async (pass): Promise<MyCredential | null> => {
      const view = await repo.getPassView(pass.id);
      if (!view || !view.event.published) return null;
      const character = characters.get(pass.id);
      return {
        passId: pass.id,
        event: view.event,
        holder: view.person.name,
        arrivedAt: pass.status === "checked_in" ? pass.checkedInAt : null,
        href: credentialHref(pass.id, await getOrCreateAccessKey(pass.id)),
        ...(character ? { character } : {}),
      };
    }),
  );
  const credentials = found.filter((credential) => credential !== null).sort((a, b) => Date.parse(b.event.startsAt) - Date.parse(a.event.startsAt));
  return { person, credentials };
}

/** Quién se ve en Mi cuenta: con el nombre de la credencial que va de tapa y el personaje que armó o, si nunca eligió uno ahí, el de una credencial. */
export async function shownAs(organizer: Organizer, credentials: readonly MyCredential[], now: number = Date.now()): Promise<{ name: string; character: string | null }> {
  const { next, past } = shelve(credentials, ({ event }) => event, now);
  const character = (await accountCharacter(organizer.id)) ?? credentials.find((credential) => credential.character)?.character ?? null;
  return { name: (next ?? past[0])?.holder ?? organizer.name, character };
}

export interface MyEvent {
  event: EventRecord;
  /** No lo creó esa cuenta: la sumaron a su equipo. */
  coorganizes: boolean;
}

/** Los eventos que esa cuenta creó y los que coorganiza, los más nuevos primero. */
export async function myEvents(repo: Repo, organizer: Organizer): Promise<MyEvent[]> {
  // Si alguna dueña autorizó esta cuenta desde que entró, ese evento aparece ya.
  await claimAccountGrants(organizer);
  const own = await repo.listEventsByOrganizer(organizer.id);
  const shared = await Promise.all((await listCoorganizedEventIds(organizer.id)).map((id) => repo.getEventById(id)));
  return [
    ...own.map((event) => ({ event, coorganizes: false })),
    ...shared.filter((event) => event !== null).map((event) => ({ event, coorganizes: true })),
  ].sort((a, b) => b.event.createdAt.localeCompare(a.event.createdAt));
}
