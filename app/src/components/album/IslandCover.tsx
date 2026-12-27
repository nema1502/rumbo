// La tapa del álbum: un evento a pantalla entera, con su isla de borde a borde y el nombre gigante. Es lo primero que se ve en
// /eventos (el que sigue) y en /cuenta (el tuyo). Los demás asoman abajo, en la hoja (<SceneMore>).
import type { ReactNode } from "react";
import { BigName } from "@/components/aura/BigName.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import type { EventIsland } from "@/components/world/cover/event-island.ts";
import { isDarkSky, skyAt } from "./hour.ts";
import { IslandLink } from "./IslandLink.tsx";
import { ASLEEP_AT, BARE_ISLAND, IslandView } from "./IslandView.tsx";

interface IslandCoverProps {
  /** El título de la página, para quien la escucha. A la vista está el evento. */
  title: string;
  name: string;
  /** Cuándo es, o a qué hora llegaste. */
  when: ReactNode;
  island: EventIsland | undefined;
  /** La luz: la hora, de 0 a 24, o null si para esa persona todavía duerme. */
  hour: number | null;
  inside?: number;
  waiting?: number;
  /** Lo que va pegado al aro, abajo a la derecha: el sello de gratis, o vos. */
  stamp?: ReactNode;
  /** La página del evento, si es lo que abre la tapa: se toca en cualquier lado, y la isla viaja. */
  href?: string;
  action?: ReactNode;
}

export function IslandCover({ title, name, when, island, hour, inside, waiting, stamp, href, action }: IslandCoverProps) {
  const { look } = island ?? BARE_ISLAND;
  const skyHour = hour ?? ASLEEP_AT;
  // Con la flecha al lado, el nombre tiene menos lugar.
  const bigName = <BigName as="strong" width={href ? 280 : 350} height={150} most={68}>{name}</BigName>;
  return (
    <Scene
      className="island-cover"
      tone={isDarkSky(look, skyHour) ? "night" : "dawn"}
      look={look}
      sky={skyAt(look, skyHour).sky}
      isle={<IslandView island={island} hour={hour} inside={inside} waiting={waiting} />}
      action={action}
    >
      <SceneBar />
      <h1 className="oculto-visual">{title}</h1>
      <div className="island-cover-words">
        <p data-dato>{when}</p>
        <h2>
          {href ? (
            <IslandLink className="island-cover-link" href={href} prefetch>
              {bigName}
              <Arrow />
            </IslandLink>
          ) : (
            bigName
          )}
        </h2>
      </div>
      {stamp}
    </Scene>
  );
}

/** Hacia dónde se va, al alcance del pulgar. */
function Arrow() {
  return (
    <svg className="island-cover-go" viewBox="-32 -32 64 64" aria-hidden="true">
      <circle r="32" fill="var(--tinta)" />
      <path d="M-13 0H11M1-11 12 0 1 11" fill="none" stroke="var(--papel)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
