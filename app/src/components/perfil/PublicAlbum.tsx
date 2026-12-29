// La página pública de una persona (/perfil/<id>), si la prendió. Es de noche: ella en grande, con el personaje que armó, su luz y su acabado, y
// sus insignias como medallas de oro. Al deslizar, las demás y los eventos que organiza. Se ve solo lo que ella marcó, y nada más. No usa hooks.
import { IslandGrid, IslandTile } from "@/components/album/IslandGrid.tsx";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { eventHour } from "@/components/album/hour.ts";
import { shelve } from "@/components/album/shelf.ts";
import { shortWhen } from "@/components/album/when.ts";
import { finishOf } from "@/components/pass/glow/finish.ts";
import { HeroStage, heroLight } from "@/components/pass/wardrobe/HeroStage.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { Scene, SceneMore } from "@/components/scene/Scene.tsx";
import type { Lang, T } from "@/i18n/index.ts";
import type { OrganizedEvent, ProfileBadge, PublicProfile } from "@/lib/perfil.ts";
import type { WorldLook } from "@/world/types.ts";
import { ProfileMedal } from "./ProfileMedal.tsx";
import { ShareProfile } from "./ShareProfile.tsx";
import "./perfil.css";

/** La luz de su escena: la del atardecer, que es cuando todo se enciende. */
export const PROFILE_HOUR = 18.5;
/** El cielo de arriba, para la barra del celular (--wall, en hero-stage.css). */
export const PROFILE_SKY = "#050409";
/** Las que se ven sin deslizar. */
const FIRST = 3;
/** Los colores de su escena: los del evento de la primera insignia. */
export const profileLook = ({ badges }: Pick<PublicProfile, "badges">): WorldLook => badges[0]?.island?.look ?? RUMBO_LOOK;

function Badge({ badge, t }: { badge: ProfileBadge; t: T }) {
  const href = badge.badgeHref ?? badge.proofHref;
  const medal = (
    <>
      <ProfileMedal name={badge.name} island={badge.island} isLit={Boolean(href)} />
      <strong data-dato>{badge.name}</strong>
    </>
  );
  return (
    <li className="perfil-medal">
      {href ? (
        <a className="tarjeta-toca" href={href} rel="noreferrer">
          {medal}
          <span className="oculto-visual">{t("perfil.comprobar")}</span>
        </a>
      ) : (
        <div>
          {medal}
          <small>{t("perfil.pendiente")}</small>
        </div>
      )}
    </li>
  );
}

interface PublicAlbumProps {
  profile: PublicProfile;
  /** Su dirección, para compartirla. */
  href: string;
  t: T;
  lang: Lang;
  now: number;
}

export function PublicAlbum({ profile, href, t, lang, now }: PublicAlbumProps) {
  const { name, community, bio, character, badges, events } = profile;
  const { next, also, later, past } = shelve(events, (event) => event, now);
  const look = profileLook(profile);
  const finish = finishOf(character);
  const medal = (badge: ProfileBadge, i: number) => <Badge key={i} badge={badge} t={t} />;
  const others = badges.slice(FIRST);
  const eventTile = (event: OrganizedEvent) => (
    <IslandTile
      key={event.href}
      name={event.name}
      href={event.href}
      island={event.island}
      hour={eventHour(event, now)}
      line={
        <>
          <span data-dato>{shortWhen(t, lang, event, now)}</span>
          {/* Antes de que empiece, un cero no cuenta nada */}
          {Date.parse(event.startsAt) <= now && <><br />{t("perfil.entradas", { n: event.entered })}</>}
        </>
      }
    />
  );
  return (
    <div className="perfil hero-light" data-finish={finish} style={heroLight(look, PROFILE_HOUR, finish)}>
      <Scene tone="night" look={look} sky={PROFILE_SKY} menu className="perfil-scene" action={<ShareProfile href={href} isMain />}>
        <HeroStage name={name} code={character} finish={finish} />
        <header className="perfil-who">
          <BigName height={104} most={64}>
            {name}
          </BigName>
          {community && <strong data-dato>{community}</strong>}
          {bio && <p data-dato>{bio}</p>}
        </header>
        {badges.length > 0 && (
          <ul className="perfil-medals" aria-label={t("perfil.insignias")}>
            {badges.slice(0, FIRST).map(medal)}
          </ul>
        )}
      </Scene>
      {(others.length > 0 || events.length > 0) && (
        <SceneMore className="album-more perfil-more" isNight>
          {others.length > 0 && (
            <section className="island-shelf">
              <h2>{t("perfil.insignias")}</h2>
              <ul className="perfil-medals perfil-all">{others.map(medal)}</ul>
            </section>
          )}
          {next && <IslandGrid title={t("perfil.proximos")}>{[next, ...also, ...later].map(eventTile)}</IslandGrid>}
          {past.length > 0 && <IslandGrid title={t("perfil.pasados")}>{past.map(eventTile)}</IslandGrid>}
        </SceneMore>
      )}
    </div>
  );
}
