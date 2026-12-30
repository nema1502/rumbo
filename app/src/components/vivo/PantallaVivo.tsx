"use client";
// La pantalla en vivo de un evento, para proyectar y para mirar desde el celular. Es una sola isla que muestra lo que está
// pasando o "El día otra vez": al pasar de una cosa a la otra no se vuelve a armar. Pide los números cada tres segundos. La
// abren personas distintas (src/lib/pantalla.ts): quien organiza, con su panel, ve además las cifras y el enlace para el
// proyector, y maneja el sorteo; el proyector y quien entra a un evento de muestra solo miran.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LiveIsland } from "@/components/world/live/LiveIsland.tsx";
import { useLiveNow } from "@/components/world/live/useLiveNow.tsx";
import { isMoment, useMidnight } from "@/components/world/live/useMidnight.ts";
import { useReplayedDay } from "@/components/world/live/useReplayedDay.tsx";
import { WallQr } from "@/components/world/live/WallQr.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { LANG_QUERY, otherLang } from "@/i18n/index.ts";
import { REHEARSAL_QUERY } from "@/lib/medianoche.ts";
import { openDialog } from "@/lib/open-dialog.ts";
import { SCREEN_KEY_QUERY, VIEW_QUERY, type ScreenAccess, type ScreenView } from "@/lib/pantalla.ts";
import type { LiveState } from "@/server/vivo.ts";
import type { EventWorld } from "@/server/world/event-world.ts";
import type { DayLog } from "@/world/replay.ts";
import { Cifras } from "./Cifras.tsx";
import { Dialogo } from "./Dialogo.tsx";
import { EnlaceProyector } from "./EnlaceProyector.tsx";
import { TarjetaSorteo } from "./TarjetaSorteo.tsx";
import { useDay } from "./useDay.ts";
import { useLive } from "./useLive.ts";

interface PantallaVivoProps {
  slug: string;
  initial: LiveState;
  acceso: ScreenAccess;
  /** Cómo es la isla del evento. */
  island: EventWorld;
  /** Las horas del día, si se abre directo en "El día otra vez". */
  day: DayLog | null;
  view: ScreenView;
  /** El ensayo de la medianoche de fin de año que pide la dirección (?ensayo=20), o null. */
  rehearsal: string | null;
}

export function PantallaVivo({ slug, initial, acceso, island, day: dayLog, view: firstView, rehearsal }: PantallaVivoProps) {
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
  const [isSettled, setSettled] = useState(false);
  const numbers = useRef<HTMLDialogElement>(null);
  const projector = useRef<HTMLDialogElement>(null);
  const raffle = useRef<HTMLDialogElement>(null);
  /** Lo que tarda en estar listo o no salió, dicho para todos. */
  const dayProblem = day.status === "ready" ? null : t(day.status === "loading" ? "mundo.vivo.dia.cargando" : "mundo.vivo.dia.error");

  // La vista queda en la dirección: si la computadora del proyector se reinicia, vuelve a la misma. El ensayo también, para repetirlo.
  const asked: Record<string, string> = rehearsal === null ? {} : { [REHEARSAL_QUERY]: rehearsal };
  const here = withKey(pathname, { ...VIEW_QUERY[view], ...asked });
  useEffect(() => window.history.replaceState(null, "", here), [here]);
  const languageHref = withKey(pathname, { ...VIEW_QUERY[view], ...asked, [LANG_QUERY]: otherLang(lang) });
  useEffect(() => {
    if (view === "numbers") openDialog(numbers.current);
  }, [view]);
  useFocusOnView(view);

  const openDay = async () => {
    if (await day.load()) setView("day");
  };

  const { event, capacity, issued, world } = live.state;
  const midnight = useMidnight({ event, generatedAt: initial.generatedAt, asked: rehearsal, isReady: isSettled });
  // Falta un minuto y la pared la mira toda la sala: lo que haya quedado abierto se cierra solo.
  const isMidnight = midnight !== null && isMoment(midnight.phase);
  useEffect(() => {
    if (!isMidnight) return;
    for (const dialog of [numbers, projector, raffle]) dialog.current?.close();
    setView("island");
  }, [isMidnight]);
  /** La pared de un evento de muestra la abre cualquiera: desde su celular puede entrar, y verse entrar. */
  const joinHref = acceso.kind === "sample" && !world.ended ? `/e/${encodeURIComponent(slug)}` : null;
  const liveNow = useLiveNow({
    slug,
    live,
    manages,
    languageHref,
    joinHref,
    midnight,
    onDay: () => void openDay(),
    onNumbers: () => setView("numbers"),
    onRaffle: () => openDialog(raffle.current),
    onProjector: () => openDialog(projector.current),
  });
  const replayedDay = useReplayedDay({
    replay: day.replay,
    isOn: view === "day",
    isReady: isSettled,
    event,
    theme: island.look.theme,
    isRunning: !world.ended,
    onLeave: () => setView("island"),
  });

  return (
    <>
      <LiveIsland
        event={event}
        capacity={capacity ?? issued}
        island={island}
        scene={(view === "day" && replayedDay) || liveNow}
        isWall={!manages}
        isRehearsal={rehearsal !== null}
        invite={joinHref && view !== "day" && <WallQr href={joinHref} label={t("mundo.vivo.cruza")} />}
        onSettled={() => setSettled(true)}
      />
      {dayProblem && (
        <p className="live-toast" role="status">
          {dayProblem}
        </p>
      )}
      <Dialogo ref={numbers} titulo={t("mundo.vivo.cifras")} onClose={() => setView("island")}>
        <Cifras state={live.state} />
      </Dialogo>
      {acceso.kind === "organizer" && (
        <>
          <EnlaceProyector ref={projector} slug={slug} screenKey={acceso.screenKey} onExpired={live.expire} />
          <Dialogo ref={raffle} titulo={t("mundo.vivo.sorteo")}>
            <TarjetaSorteo slug={slug} raffle={live.state.raffle} timezone={event.timezone} onChange={live.refresh} onExpired={live.expire} />
          </Dialogo>
        </>
      )}
    </>
  );
}

/** Al pasar del vivo al día, o al revés, se va el botón que se tocó: el foco pasa al que lleva data-arrive. */
function useFocusOnView(view: ScreenView): void {
  const isDay = view === "day";
  const was = useRef(isDay);
  useEffect(() => {
    if (was.current === isDay) return;
    was.current = isDay;
    document.querySelector<HTMLElement>("[data-arrive]")?.focus();
  }, [isDay]);
}
