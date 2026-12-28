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
import type { PlaceId, WorldNews } from "@/world/types.ts";
import { World, skyLight } from "@/world/World.tsx";
import { Ending } from "./Ending.tsx";
import { EnteredCount } from "./EnteredCount.tsx";
import { HandedOut } from "./HandedOut.tsx";
import { withPlacesInUse } from "./places.ts";
import type { Scene } from "./scene.ts";
import { SponsorCard } from "./SponsorCard.tsx";
import { lineFor } from "./tape.ts";
import { useForAWhile } from "./useForAWhile.ts";
import { useFreeSpace } from "./useFreeSpace.ts";
import { useTape } from "./useTape.ts";
import { VoteCard } from "./VoteCard.tsx";
import { WinnerMoment } from "./WinnerMoment.tsx";
import "./live.css";

/** Cuánto se queda quien ganó el sorteo: es una sola vez en todo el evento. */
const WINNER_MS = 8000;

interface LiveIslandProps {
  event: LiveState["event"];
  capacity: number;
  island: EventWorld;
  scene: Scene;
  /** La pared se mira y no se toca: sin esto, los lugares son botones que acercan la cámara. */
  isWall: boolean;
  /** Lo que va en la esquina de una pared abierta a cualquiera: cómo entrar. */
  invite: ReactNode;
  /** La isla ya se ve como se va a ver: recién ahí empieza el día. */
  onSettled(): void;
}

export function LiveIsland({ event, capacity, island, scene, isWall, invite, onSettled }: LiveIslandProps) {
  const t = useT();
  const lang = useLang();
  const { kind, isFinished, now, clock, time, intro, idle, status, notice, controls } = scene;
  const { world, served } = now;
  /** Lo que la isla ya mostró: los números de al lado esperan a la persona que los hace subir. */
  const [shown, setShown] = useState(world);
  const [selected, setSelected] = useState<PlaceId | null>(null);
  const [places, setPlaces] = useState(() => withPlacesInUse(island.places, world));
  const placesInUse = withPlacesInUse(places, world);
  if (placesInUse !== places) setPlaces(placesInUse);
  const meal = mealName(served);
  const names = useMemo(() => (meal ? { food: meal } : undefined), [meal]);

  const isStill = Boolean(notice);
  const isOver = isFinished && !isStill;
  const { tape, say } = useTape(intro);
  const [closeUp, setCloseUp] = useState<PlaceId | null>(null);
  const [winner, setWinner] = useForAWhile<number>(WINNER_MS);
  /** Alguien pudo volver la línea del día para atrás, y entonces nadie ganó todavía. Y en la foto del final ya está dicho. */
  const winnerNow = winner !== null && !isOver && world.raffle?.winner === winner ? winner : null;
  const tell = (news: WorldNews) => {
    // Con el final a la vista ya está todo dicho.
    if (isOver) return;
    if (news.kind === "raffleWinner") setWinner(news.pass);
    say(lineFor(news, { t, lang, template: island.template, registered: world.registered, sponsor: world.sponsor, isReplay: kind === "day" }));
  };
  useSignalBack(isStill, () => say({ text: t("mundo.vivo.cinta.volvio"), weight: "big" }));

  const { stage, hole, frame, panels } = useFreeSpace();
  const hour = hourIn(clock, event.timezone);
  const light = skyLight(island.look.theme, hour, "live");
  const [open, setOpen] = useState<"sponsor" | "vote" | null>(null);
  const toggle = (card: "sponsor" | "vote") => () => setOpen(open === card ? null : card);
  const text = tape.line?.text ?? idle;

  return (
    <div
      className="live"
      data-light={light}
      data-page-light={light}
      data-kind={kind}
      data-still={isStill || undefined}
      data-over={isOver || undefined}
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
            panels={panels}
            selected={selected}
            still={isStill}
            party={isOver}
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

        {isOver ? (
          <Ending name={event.name} world={world} />
        ) : (
          <EnteredCount name={event.name} entered={shown.entered} registered={shown.registered} time={time} status={status} />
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
