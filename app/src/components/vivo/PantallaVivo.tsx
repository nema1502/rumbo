"use client";
// La pantalla en vivo de un evento, para proyectar y para mirar desde el celular. Tiene tres vistas: la isla con lo que está
// pasando, las cifras grandes de siempre y "El día otra vez". Pide los números cada tres segundos. La abren dos personas
// distintas (src/lib/pantalla.ts): quien organiza, con su panel, ve además el enlace para el proyector y maneja el sorteo; el
// proyector, con ese enlace, solo mira.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LiveNow } from "@/components/world/live/LiveNow.tsx";
import { ReplayedDay } from "@/components/world/live/ReplayedDay.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { LANG_QUERY, otherLang } from "@/i18n/index.ts";
import { SCREEN_KEY_QUERY, VIEW_QUERY, type ScreenAccess, type ScreenView } from "@/lib/pantalla.ts";
import type { LiveState } from "@/server/vivo.ts";
import type { EventWorld } from "@/server/world/event-world.ts";
import type { DayLog } from "@/world/replay.ts";
import { Dialogo } from "./Dialogo.tsx";
import { EnlaceProyector } from "./EnlaceProyector.tsx";
import { TarjetaSorteo } from "./TarjetaSorteo.tsx";
import { useDay } from "./useDay.ts";
import { useLive } from "./useLive.ts";
import { VistaCifras } from "./VistaCifras.tsx";

interface PantallaVivoProps {
  slug: string;
  initial: LiveState;
  acceso: ScreenAccess;
  /** Cómo es la isla del evento. */
  island: EventWorld;
  /** Las horas del día, si se abre directo en "El día otra vez". */
  day: DayLog | null;
  view: ScreenView;
}

export function PantallaVivo({ slug, initial, acceso, island, day: dayLog, view: firstView }: PantallaVivoProps) {
  const t = useT();
  const lang = useLang();
  const pathname = usePathname();
  const manages = acceso.kind === "organizer";
  // Todo se pide con lo mismo que abrió la página: la cookie del panel, o la clave del enlace del proyector.
  const key: Record<string, string> = acceso.kind === "screen" ? { [SCREEN_KEY_QUERY]: acceso.key } : {};
  const withKey = (path: string, query: Record<string, string> = {}) => {
    const text = new URLSearchParams({ ...key, ...query }).toString();
    return text ? `${path}?${text}` : path;
  };

  const live = useLive(withKey(`/api/vivo/${slug}`), initial);
  const day = useDay(withKey(`/api/vivo/${slug}/dia`), dayLog);
  const [view, setView] = useState(firstView);
  const projector = useRef<HTMLDialogElement>(null);
  const raffle = useRef<HTMLDialogElement>(null);
  /** Lo que tarda en estar listo o no salió, dicho para todos. */
  const dayProblem = day.status === "ready" ? null : t(day.status === "loading" ? "mundo.vivo.dia.cargando" : "mundo.vivo.dia.error");

  // La vista queda en la dirección: si la computadora del proyector se reinicia, vuelve a la misma.
  const here = withKey(pathname, VIEW_QUERY[view]);
  useEffect(() => window.history.replaceState(null, "", here), [here]);
  const languageHref = withKey(pathname, { ...VIEW_QUERY[view], [LANG_QUERY]: otherLang(lang) });

  // Al cambiar de vista desaparece el botón que se tocó: el foco pasa al que la vista nueva marca con data-arrive.
  const shownView = useRef(view);
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    document.querySelector<HTMLElement>("[data-arrive]")?.focus();
  }, [view]);

  const openDay = async () => {
    if (await day.load()) setView("day");
  };

  const { event, capacity, issued, world } = live.state;
  return (
    <>
      {view === "numbers" && (
        <VistaCifras
          slug={slug}
          live={live}
          manages={manages}
          languageHref={languageHref}
          onIsland={() => setView("island")}
          onProjector={() => projector.current?.showModal()}
        />
      )}
      {view === "day" && day.replay && (
        <ReplayedDay
          replay={day.replay}
          isRunning={!world.ended}
          event={event}
          capacity={capacity ?? issued}
          island={island}
          wall={!manages}
          onLeave={() => setView("island")}
        />
      )}
      {view === "island" && (
        <LiveNow
          slug={slug}
          live={live}
          island={island}
          manages={manages}
          languageHref={languageHref}
          onDay={() => void openDay()}
          onNumbers={() => setView("numbers")}
          onRaffle={() => raffle.current?.showModal()}
          onProjector={() => projector.current?.showModal()}
        />
      )}
      {dayProblem && (
        <p className="live-toast" role="status">
          {dayProblem}
        </p>
      )}

      {acceso.kind === "organizer" && (
        <>
          <EnlaceProyector ref={projector} slug={slug} screenKey={acceso.screenKey} onExpired={live.expire} />
          <Dialogo ref={raffle}>
            <TarjetaSorteo slug={slug} raffle={live.state.raffle} timezone={event.timezone} manages onChange={live.refresh} onExpired={live.expire} />
            <button type="button" className="viv-enlace viv-enlace-boton" onClick={() => raffle.current?.close()}>
              {t("mundo.vivo.cerrar")}
            </button>
          </Dialogo>
        </>
      )}
    </>
  );
}
