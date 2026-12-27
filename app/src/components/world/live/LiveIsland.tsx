"use client";
// La isla a pantalla entera el día del evento, con lo que hay que leer alrededor: cuánta gente entró, qué entregó cada mesa,
// el auspicio, la votación y una cinta con lo último que pasó. Sirve igual para lo que pasa ahora y para "El día otra vez":
// recibe los totales de un momento y su hora, y no sabe de dónde salen.
import { useState, type ReactNode } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import type { EventWorld } from "@/server/world/event-world.ts";
import type { LiveState } from "@/server/vivo.ts";
import { hourIn } from "@/world/clock.ts";
import type { ReplayFrame } from "@/world/replay.ts";
import type { PlaceId, WorldNews } from "@/world/types.ts";
import { World, lightAt } from "@/world/World.tsx";
import { EnteredCard } from "./EnteredCard.tsx";
import { HandedOut } from "./HandedOut.tsx";
import { withPlacesInUse } from "./places.ts";
import { liveRows } from "./rows.ts";
import { agreeing } from "./shown.ts";
import { SponsorCard } from "./SponsorCard.tsx";
import { lineFor } from "./tape.ts";
import { useHole } from "./useHole.ts";
import { useTape } from "./useTape.ts";
import { VoteCard } from "./VoteCard.tsx";
import "./live.css";

export interface LiveIslandProps {
  event: LiveState["event"];
  capacity: number;
  island: EventWorld;
  /** Lo que se ve: los totales y los canjes de ese momento. */
  now: ReplayFrame;
  /** Qué hora era, en milisegundos. */
  clock: number;
  /** Con qué frase empieza la cinta. Al cambiar, la cinta empieza de nuevo. */
  headline: string;
  /** Si se está en vivo, sin señal o repitiendo el día, al lado de la hora. */
  status: ReactNode;
  /** Sin señal: todo queda quieto y se dice por qué. */
  notice?: ReactNode;
  /** La pared se mira y no se toca: sin esto, los lugares son botones que acercan la cámara. */
  wall: boolean;
  /** Los botones, o la línea del día. */
  children: ReactNode;
}

export function LiveIsland({ event, capacity, island, now, clock, headline, status, notice, wall, children }: LiveIslandProps) {
  const t = useT();
  const lang = useLang();
  const { world, served } = now;
  /** Lo que la isla ya mostró: los números de al lado esperan a la persona que los hace subir. */
  const [seen, setSeen] = useState(world);
  const shown = agreeing(seen);
  const [selected, setSelected] = useState<PlaceId | null>(null);
  const [places, setPlaces] = useState(() => withPlacesInUse(island.places, world));
  const placesInUse = withPlacesInUse(places, world);
  if (placesInUse !== places) setPlaces(placesInUse);

  const { hole, frame } = useHole();
  const { tape, say } = useTape(headline);
  const tell = (news: WorldNews) => {
    // Una moneda que cayó antes de que esa persona termine de cruzar el puente todavía no figura al lado: no se anuncia.
    if (news.kind === "counted" && news.total > shown.entered) return;
    say(lineFor(news, { t, lang, served, sponsor: world.sponsor }));
  };
  const hour = hourIn(clock, event.timezone);
  const { sponsor, vote } = shown;

  return (
    <div className="live" data-light={lightAt(hour)} data-still={notice ? true : undefined}>
      <div className="live-stage">
        <div className="live-world" data-framed={frame ? true : undefined}>
          <World
            mode="live"
            name={event.name}
            city={event.place}
            look={island.look}
            capacity={capacity}
            hour={hour}
            places={places}
            options={island.options}
            state={world}
            frame={frame}
            selected={selected}
            still={Boolean(notice)}
            label={t("mundo.vivo.isla", { evento: event.name })}
            onPlace={wall ? undefined : (id) => setSelected((before) => (before === id ? null : id))}
            onNews={tell}
            onShown={setSeen}
          />
        </div>

        <div className="live-side">
          <EnteredCard
            name={event.name}
            entered={shown.entered}
            registered={shown.registered}
            time={formatDate(lang, new Date(clock).toISOString(), event.timezone, { hour: "2-digit", minute: "2-digit" })}
            status={status}
          />
          <HandedOut rows={liveRows(t, served, shown)} />
        </div>

        <div className="live-middle">
          <div className="live-hole" ref={hole} />
          <p className="live-tape" aria-hidden="true" data-coin={tape.line.coin}>
            <span key={tape.line.text}>{tape.line.text}</span>
          </p>
          <p className="oculto-visual" role="status">
            {tape.spoken}
          </p>
          {notice && <div className="live-notice">{notice}</div>}
        </div>

        {(sponsor || (vote && vote.status !== "ready")) && (
          <div className="live-side">
            {sponsor && <SponsorCard sponsor={sponsor} entered={shown.entered} />}
            {vote && <VoteCard vote={vote} />}
          </div>
        )}

        <div className="live-controls">{children}</div>
      </div>
    </div>
  );
}
