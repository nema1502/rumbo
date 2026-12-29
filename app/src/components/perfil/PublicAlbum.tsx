import { IslandGrid, IslandTile } from "@/components/album/IslandGrid.tsx";
import { IslandView } from "@/components/album/IslandView.tsx";
import { eventHour } from "@/components/album/hour.ts";
import { shelve } from "@/components/album/shelf.ts";
import { shortWhen } from "@/components/album/when.ts";
import { Person } from "@/components/scene/Person.tsx";
import type { Lang, T } from "@/i18n/index.ts";
import type { OrganizedEvent, ProfileBadge, PublicProfile } from "@/lib/perfil.ts";
import "./perfil.css";

function Badge({ badge, t }: { badge: ProfileBadge; t: T }) {
  const href = badge.badgeHref || badge.proofHref;
  const tile = (
    <>
      <IslandView mini island={badge.island} hour={12} />
      <strong data-dato>{badge.name}</strong>
      <small>{t(href ? "perfil.comprobar" : "perfil.pendiente")}</small>
    </>
  );
  return (
    <li className="island-tile">
      {href ? <a className="tarjeta-toca" href={href} rel="noreferrer">{tile}</a> : <div className="perfil-pending">{tile}</div>}
    </li>
  );
}

export function PublicAlbum({ profile, t, lang, now }: { profile: PublicProfile; t: T; lang: Lang; now: number }) {
  const { name, community, bio, badges, events } = profile;
  const { next, also, later, past } = shelve(events, (event) => event, now);
  const eventTile = (event: OrganizedEvent) => (
    <IslandTile
      key={event.href}
      name={event.name}
      href={event.href}
      island={event.island}
      hour={eventHour(event, now)}
      line={<><span data-dato>{shortWhen(t, lang, event, now)}</span><br />{t("perfil.entradas", { n: event.entered })}</>}
    />
  );
  return (
    <article className="perfil">
      <header className="perfil-header">
        <Person seed={name} className="perfil-person" pose="wave" />
        <div data-dato>
          <h1>{name}</h1>
          {community && <strong>{community}</strong>}
          {bio && <p>{bio}</p>}
        </div>
      </header>
      {!badges.length && !events.length && <p>{t("perfil.vacio")}</p>}
      {badges.length > 0 && (
        <IslandGrid title={t("perfil.insignias")}>
          {badges.map((badge, i) => <Badge key={i} badge={badge} t={t} />)}
        </IslandGrid>
      )}
      {next && <IslandGrid title={t("perfil.proximos")}>{[next, ...also, ...later].map(eventTile)}</IslandGrid>}
      {past.length > 0 && <IslandGrid title={t("perfil.pasados")}>{past.map(eventTile)}</IslandGrid>}
    </article>
  );
}
