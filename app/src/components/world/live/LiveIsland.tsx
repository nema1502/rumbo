"use client";
// La isla a pantalla entera el día del evento: el mundo, y encima un número enorme. Lo demás aparece cuando hace falta y se va:
// la plata y los votos en una esquina, lo que pasa una sola vez en la cinta, quien ganó el sorteo a pantalla entera y, al
// terminar, cómo salió. Sirve igual para el vivo y para "El día otra vez" (scene.ts).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import type { EventWorld } from "@/server/world/event-world.ts";
import type { LiveState } from "@/server/vivo.ts";
import { hourIn } from "@/world/clock.ts";
import { mealName } from "@/world/tables.ts";
import type { PlaceId, Rect, WorldNews } from "@/world/types.ts";
import { World, skyLight } from "@/world/World.tsx";
import { DayTitle } from "./DayTitle.tsx";
import { Ending } from "./Ending.tsx";
import { EnteredCount } from "./EnteredCount.tsx";
import { HandedOut } from "./HandedOut.tsx";
import { withPlacesInUse } from "./places.ts";
import { MidnightLayer, RehearsalTag, SmallClock } from "./Midnight.tsx";
import type { Scene } from "./scene.ts";
import { SoundInCorner, SoundInvite } from "./SoundButton.tsx";
import { SponsorCard } from "./SponsorCard.tsx";
import { lineFor } from "./tape.ts";
import { useForAWhile } from "./useForAWhile.ts";
import { useFreeSpace } from "./useFreeSpace.ts";
import { isMoment } from "./useMidnight.ts";
import { useTape } from "./useTape.ts";
import { useWallSound } from "./useWallSound.ts";
import { VoteCard } from "./VoteCard.tsx";
import { WinnerMoment } from "./WinnerMoment.tsx";
import "./live.css";

/** Cuánto se queda quien ganó el sorteo: es una sola vez en todo el evento. */
const WINNER_MS = 8000;
/** En la medianoche los paneles se corren, y no tapan nada. */
const NO_PANELS: readonly Rect[] = [];

interface LiveIslandProps {
  event: LiveState["event"];
  capacity: number;
  island: EventWorld;
  scene: Scene;
  /** La pared se mira y no se toca: sin esto, los lugares son botones que acercan la cámara. */
  isWall: boolean;
  /** La página se abrió para ensayar la medianoche (?ensayo=20). */
  isRehearsal?: boolean;
  /** Lo que va en la esquina de una pared abierta a cualquiera: cómo entrar. */
  invite: ReactNode;
  /** La isla ya se ve como se va a ver: recién ahí empieza el día. */
  onSettled(): void;
}

export function LiveIsland({ event, capacity, island, scene, isWall, isRehearsal = false, invite, onSettled }: LiveIslandProps) {
  const t = useT();
  const lang = useLang();
  const { kind, isFinished, now, clock, time, intro, idle, status, controls, midnight, day } = scene;
  const { world, served } = now;
  /** Lo que la isla ya mostró: los números de al lado esperan a la persona que los hace subir. */
  const [shown, setShown] = useState(world);
  const [selected, setSelected] = useState<PlaceId | null>(null);
  const [places, setPlaces] = useState(() => withPlacesInUse(island.places, world));
  const placesInUse = withPlacesInUse(places, world);
  if (placesInUse !== places) setPlaces(placesInUse);
  const meal = mealName(served);
  const names = useMemo(() => (meal ? { food: meal } : undefined), [meal]);

  // Las doce son las doce aunque se haya caído la señal: ya no hace falta, y el aviso espera a que terminen los fuegos.
  const isMidnight = midnight !== null && isMoment(midnight.phase);
  const sound = useWallSound(event, scene, isRehearsal);
  const notice = isMidnight ? null : scene.notice;
  const isStill = Boolean(notice);
  const isOver = isFinished && !isStill && !isMidnight;
  const { tape, say } = useTape(intro);
  const [closeUp, setCloseUp] = useState<PlaceId | null>(null);
  const [winner, setWinner] = useForAWhile<number>(WINNER_MS);
  /** Alguien pudo volver la línea del día para atrás, y entonces nadie ganó todavía. Y en la foto del final ya está dicho. */
  const winnerNow = winner !== null && !isOver && !isMidnight && world.raffle?.winner === winner ? winner : null;
  const tell = (news: WorldNews) => {
    // Con el final a la vista ya está todo dicho.
    if (isOver) return;
    if (news.kind === "raffleWinner") setWinner(news.pass);
    if (news.kind === "entered" && kind === "day") sound.person(news.total);
    say(lineFor(news, { t, lang, template: island.template, registered: world.registered, sponsor: world.sponsor, isReplay: kind === "day" }));
  };
  useSignalBack(isStill, () => say({ text: t("mundo.vivo.cinta.volvio"), weight: "big" }));

  const { stage, hole, frame, panels } = useFreeSpace();
  const hour = hourIn(clock, event.timezone);
  const light = skyLight(island.look.theme, hour, "live");
  const [open, setOpen] = useState<"sponsor" | "vote" | null>(null);
  const toggle = (card: "sponsor" | "vote") => () => setOpen(open === card ? null : card);
  const text = tape.line?.text ?? idle;
  const { phase, year, since } = midnight ?? {};
  const forIsland = useMemo(() => (phase && year && since ? { phase, year, since } : null), [phase, year, since]);

  return (
    <div
      className="live"
      data-light={light}
      data-page-light={light}
      data-kind={kind}
      data-still={isStill || undefined}
      data-over={isOver || undefined}
      data-midnight={midnight?.phase}
      data-moment={isMidnight || undefined}
      // La cámara se acercó a algo: queda el número, y lo demás no lo tapa.
      data-cinema={(!isOver && (closeUp !== null || winnerNow !== null)) || undefined}
    >
      <div className="live-stage" ref={stage}>
        <div className="live-world" data-framed={frame ? true : undefined}>
          <World
            mode="live"
            name={event.name}
            template={island.template}
            city={event.place}
            look={island.look}
            capacity={capacity}
            hour={hour}
            places={places}
            options={island.options}
            names={names}
            state={world}
            frame={frame}
            panels={isMidnight ? NO_PANELS : panels}
            selected={selected}
            still={isStill}
            // La noche que cruzó el año ya es de negro y oro: ahí los papelitos de colores sobran.
            party={isOver && !midnight}
            midnight={forIsland}
            label={t("mundo.vivo.isla", { evento: event.name })}
            onPlace={isWall ? undefined : (id) => setSelected((before) => (before === id ? null : id))}
            onNews={tell}
            onShown={setShown}
            onSettled={onSettled}
            onCloseUp={setCloseUp}
          />
        </div>
        <div className="live-hole" ref={hole} />
        {winnerNow !== null && <WinnerMoment pass={winnerNow} />}
        {isMidnight && <MidnightLayer midnight={midnight} entered={world.entered} />}
        {midnight?.isRehearsal && <RehearsalTag />}
        {isMidnight && kind === "live" && <SoundInCorner isEarly={midnight.phase === "lastMinute"} />}
        {day && <DayTitle event={event} player={day} />}
        {/* A quien abre el día con un enlace le falta un toque para oírlo: se le ofrece hasta que empieza la cuenta. */}
        {day && !midnight && (
          <div className="sound-offer">
            <SoundInvite />
          </div>
        )}

        {isOver ? (
          <Ending name={event.name} world={world} />
        ) : (
          <EnteredCount
            name={event.name}
            entered={shown.entered}
            registered={shown.registered}
            time={time}
            status={
              midnight?.phase === "soon" ? (
                <>
                  <SmallClock count={midnight.count} />
                  <SoundInvite evenMuted />
                </>
              ) : (
                status
              )
            }
          />
        )}
        {!isOver && (
          <div className="live-corner">
            <HandedOut served={served} />
            {invite}
          </div>
        )}
        {!isOver && (
          <div className="live-side">
            {shown.sponsor && <SponsorCard sponsor={shown.sponsor} isOpen={open === "sponsor"} onToggle={toggle("sponsor")} />}
            {shown.vote && <VoteCard vote={shown.vote} theme={island.look.theme} isOpen={open === "vote"} onToggle={toggle("vote")} />}
          </div>
        )}

        <div className="live-foot">
          {text && !isOver && !isStill && (
            <p className="live-tape" aria-hidden="true" data-money={tape.line?.isMoney}>
              <span key={text}>{text}</span>
            </p>
          )}
          <p className="oculto-visual" role="status">
            {tape.spoken}
          </p>
          <div className="live-controls" data-panel>
            {controls}
          </div>
        </div>
        {notice && <div className="live-notice">{notice}</div>}
      </div>
    </div>
  );
}

/** Avisa cuando vuelve la señal: es lo que quiere saber quien miraba la pantalla quieta. */
function useSignalBack(isStill: boolean, onBack: () => void): void {
  const was = useRef(isStill);
  const tell = useRef(onBack);
  useEffect(() => {
    tell.current = onBack;
  });
  useEffect(() => {
    if (was.current && !isStill) tell.current();
    was.current = isStill;
  }, [isStill]);
}
