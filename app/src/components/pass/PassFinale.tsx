"use client";
// Lo que se dice en la credencial del final, y sus botones. El dibujo, y todo lo que usa la placa de video, se carga recién cuando
// hace falta: quien solo muestra su QR en la puerta no lo baja.
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { medalFace } from "@/components/badge/face.ts";
import { Seal } from "@/components/badge/Seal.tsx";
import type { PassBadge } from "@/components/badge/useBadge.ts";
import type { PassDay } from "@/components/world/path/stops.ts";
import { GameDoorIfOpen } from "@/components/sponsor/game/GameDoorIfOpen.tsx";
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import type { DatosCredencial } from "@/lib/credencial-local.ts";
import { hourIn } from "@/world/clock.ts";
import type { OptionalPlaceId, WorldLook } from "@/world/types.ts";
import { FULL_GLOW, glowFrom } from "./day.ts";
import type { PosterSource } from "./midnight/PassMidnight.tsx";
import type { PassEvent } from "./PassScene.tsx";
import { useOwnCharacter } from "./wardrobe/OwnCharacter.tsx";

const GlowCard = dynamic(() => import("./glow/GlowCard.tsx").then((m) => m.GlowCard), { ssr: false });
/** Sin la hora en que entró, la luz es la de la mañana. */
const MORNING = 8;

interface PassFinaleProps {
  view: DatosCredencial;
  event: PassEvent;
  day: PassDay;
  look: WorldLook;
  places: readonly OptionalPlaceId[];
  others: number;
  role?: string;
  /** Terminó la guía del evento de muestra. */
  isComplete: boolean;
  /** La clave del enlace. Sin ella no hay sello. */
  accessKey: string;
  badge: PassBadge;
  /** Solo en un evento que cruza el año: desde las doce, lo que se comparte es el afiche. */
  poster?: PosterSource;
}

export function PassFinale({ view, event, day, look, places, others, role, isComplete, accessKey, badge, poster }: PassFinaleProps) {
  const t = useT();
  const lang = useLang();
  const own = useOwnCharacter();
  const { arrival } = useEstadoCredencial();
  const { place = null, at = null } = arrival ?? {};
  const say = (options: Intl.DateTimeFormatOptions) => (at ? formatDate(lang, at, event.timezone, options) : "");
  const [date, time, fullDate] = [say({ day: "numeric", month: "short" }), say({ hour: "2-digit", minute: "2-digit" }), say({ day: "numeric", month: "short", year: "numeric" })];
  const medal = useMemo(() => medalFace({ look, places, at, timezone: event.timezone, number: place, engraved: [event.name, fullDate] }), [look, places, at, event.timezone, event.name, place, fullDate]);
  return (
    <GlowCard
      character={own ? own.code : view.person.character}
      isDressing={own?.isOpen}
      onDress={own?.open}
      onPaint={own?.paint}
      poster={poster}
      look={look}
      places={places}
      others={others}
      place={place}
      hour={at ? hourIn(Date.parse(at), event.timezone) : MORNING}
      glow={isComplete ? FULL_GLOW : glowFrom(day, view.kind)}
      lead={t("pase.somos")}
      seal={accessKey ? (stage) => <Seal passId={view.pass.id} accessKey={accessKey} event={event.name} when={[date, time].filter(Boolean).join(", ")} face={medal} own={badge} stage={stage} /> : undefined}
      words={{
        event: event.name,
        date,
        time,
        lead: t("pase.conmigo"),
        number: place === null ? "" : String(place),
        name: view.person.name,
        role,
      }}
      {...(isComplete && {
        title: t("pase.fin"),
        action: (
          <a className="boton boton-primario" href="/admin/nuevo">
            {t("pase.armar")}
          </a>
        ),
        // Lo abre en la hoja, que está más abajo en esta página
        foot: (
          <div className="glow-feet">
            <a className="glow-check" href="#comprobar">
              {t("pase.hoja.comprobar")}
            </a>
            <GameDoorIfOpen />
          </div>
        ),
      })}
    />
  );
}
