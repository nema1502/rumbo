// La pantalla de /cuenta: tu evento de tapa, con vos parada adelante, y al deslizar el álbum: los que vienen, los de antes, con
// la luz de la hora en que llegaste, y los que armás. Una isla duerme hasta que llegás: ahí se le prende la luz. A vos se te toca para
// vestirte (pass/wardrobe). Quien solo arma eventos, y no fue a ninguno, ve los suyos (OrganizerAlbum.tsx).
import type { ReactNode } from "react";
import { finishOf } from "@/components/pass/glow/finish.ts";
import { GlowPerson } from "@/components/pass/glow/GlowPerson.tsx";
import { OwnCharacter } from "@/components/pass/wardrobe/OwnCharacter.tsx";
import { OwnPerson } from "@/components/pass/wardrobe/OwnPerson.tsx";
import { SceneMore } from "@/components/scene/Scene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { EventIsland } from "@/components/world/cover/event-island.ts";
import type { Lang, T } from "@/i18n/index.ts";
import type { MyCredential, MyEvent } from "@/server/cuenta.ts";
import { hourIn } from "@/world/clock.ts";
import { EmptyCover } from "./EmptyCover.tsx";
import { RUMBO_LOOK } from "./EmptySea.tsx";
import { IslandCover } from "./IslandCover.tsx";
import { InstallRumbo } from "./InstallRumbo.tsx";
import { BuildTile, IslandGrid, IslandTile } from "./IslandGrid.tsx";
import { inOrder, OwnTile } from "./OwnTile.tsx";
import { shelve } from "./shelf.ts";
import { clockAt, shortWhen } from "./when.ts";

export interface AccountAlbumProps {
  t: T;
  lang: Lang;
  now: number;
  /** Cómo se llama quien entró, o vacío si no se sabe: el nombre de la credencial de la tapa o, sin ninguna, el de su cuenta. */
  name: string;
  /** El personaje que armó, si armó uno. */
  character: string | null;
  credentials: readonly MyCredential[];
  events: readonly MyEvent[];
  islands: ReadonlyMap<string, EventIsland>;
  /** La página del evento de muestra, para quien todavía no tiene ninguno. Sin él, la lista. */
  samplePath: string;
  /** Lo que falta en el álbum, si no se pudo saber de quién es la cuenta. */
  notice?: ReactNode;
  /** Quién entró, y cómo salir. */
  account: ReactNode;
}

export function AccountAlbum({ t, lang, now, name, character, credentials, events, islands, samplePath, notice, account }: AccountAlbumProps) {
  const mine = shelve(credentials, ({ event }) => event, now);
  const cover = mine.next ?? mine.past[0];
  const figure = <GlowPerson seed={name} code={character} finish={finishOf(character)} />;
  const running = inOrder(events, now).map((own) => <OwnTile key={own.event.id} t={t} lang={lang} now={now} island={islands.get(own.event.id)} {...own} />);

  /** A la que llegaste, la luz de esa hora. La otra duerme. */
  const hourOf = ({ event, arrivedAt }: MyCredential) => (arrivedAt ? hourIn(Date.parse(arrivedAt), event.timezone) : null);
  const lineOf = ({ event, arrivedAt }: MyCredential) =>
    arrivedAt ? t("album.llegaste", { hora: clockAt(lang, arrivedAt, event.timezone) }) : <span data-dato>{shortWhen(t, lang, event, now)}</span>;

  const pass = (credential: MyCredential) => (
    <IslandTile key={credential.passId} href={credential.href} name={credential.event.name} line={lineOf(credential)} island={islands.get(credential.event.id)} hour={hourOf(credential)} />
  );
  const rows = [
    { title: t("album.tambien"), tiles: mine.also.map(pass) },
    { title: t("album.despues"), tiles: mine.later.map(pass) },
    { title: t("album.antes"), tiles: mine.past.filter((credential) => credential !== cover).map(pass) },
    { title: t(running.length > 0 ? "album.organizas" : "album.mas"), tiles: [...running, <BuildTile key="build" t={t} />] },
  ].filter(({ tiles }) => tiles.length > 0);

  return (
    <OwnCharacter name={name} saved={character} look={(cover && islands.get(cover.event.id)?.look) ?? RUMBO_LOOK}>
      {cover ? (
        <IslandCover
          title={t("album.titulo")}
          name={cover.event.name}
          when={lineOf(cover)}
          island={islands.get(cover.event.id)}
          hour={hourOf(cover)}
          stamp={<OwnPerson className="cover-person" figure={figure} hasArrived={cover.arrivedAt !== null} glow={cover.arrivedAt ? 2 : 0} />}
          action={
            <BotonEnlace href={cover.href} grande prefetch={false}>
              {t(mine.next ? "album.abrirQr" : "album.recuerdo")}
            </BotonEnlace>
          }
        />
      ) : (
        <EmptyCover
          title={t("album.vacio")}
          stamp={<OwnPerson className="cover-person" figure={figure} />}
          action={
            <>
              <BotonEnlace href={samplePath} grande>
                {t("album.probar")}
              </BotonEnlace>
              <BotonEnlace href="/admin/nuevo" variante="secundario">
                {t("album.armar")}
              </BotonEnlace>
            </>
          }
        />
      )}
      <SceneMore className="album-more">
        {notice}
        {cover && rows.map(({ title, tiles }) => <IslandGrid key={title} title={title}>{tiles}</IslandGrid>)}
        <InstallRumbo />
        {account}
      </SceneMore>
    </OwnCharacter>
  );
}
