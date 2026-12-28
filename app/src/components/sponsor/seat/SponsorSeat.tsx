"use client";
// La página de quien auspicia un evento de verdad: el trato y un botón, la plata guardándose, y su lugar. En qué escena está sale de lo que
// contesta el servidor (seat-view.ts); lo que se toca, de useSeat.ts.
import { useState, type ReactNode } from "react";
import { wave } from "@/components/aura/camera.ts";
import type { SceneTone } from "@/components/aura/Scene.tsx";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { WorldLook } from "@/world/types.ts";
import { DealScene } from "./DealScene.tsx";
import { PuttingScene } from "./PuttingScene.tsx";
import { DealMore, SeatMore, type SeatEvent } from "./SeatMore.tsx";
import { SeatScene } from "./SeatScene.tsx";
import { gestureOf, sceneOf } from "./seat-view.ts";
import { useSeat, type SeatOptions } from "./useSeat.ts";

interface SponsorSeatProps extends SeatOptions {
  path: string;
  event: SeatEvent;
  look: WorldLook;
  tone: SceneTone;
  /** La isla del evento, con la fuente esperando. */
  isle: ReactNode;
}

export function SponsorSeat({ path, event, look, tone, isle, ...options }: SponsorSeatProps) {
  const t = useT();
  const lang = useLang();
  const seat = useSeat(options);
  const [notThat, setNotThat] = useState<ReadonlySet<string>>(new Set());
  const { deal } = options;
  const { state, isKnown, isOver, trouble } = seat;
  const scene = sceneOf({ state, doing: seat.doing, isKnown, isOver });

  if (seat.isCut) return <LostScene title={t("auspicia.cortado.titulo")} line={t("auspicia.cortado.texto")} />;
  switch (scene) {
    case "putting":
      return <PuttingScene look={look} event={event.name} total={formatAmount(lang, state.deposit)} doing={seat.doing} hasLanded={seat.hasLanded} />;
    case "late":
      return <LostScene title={t("auspicia.tarde.titulo")} line={t("auspicia.tarde.texto")} />;
    case "other":
      return (
        <LostScene
          title={t("auspicia.otro.titulo")}
          line={t("auspicia.otro.texto")}
          action={
            state.path && (
              <BotonEnlace href={state.path} prefetch={false}>
                {t("auspicia.otro.ver")}
              </BotonEnlace>
            )
          }
        />
      );
    case "seat":
      return (
        <>
          <SeatScene
            look={look}
            event={event.name}
            deal={deal}
            state={state}
            gesture={gestureOf(state, isOver, notThat)}
            isKnown={isKnown}
            isOver={isOver}
            isClosing={seat.isClosing}
            isCounting={seat.isCounting}
            changing={seat.changing}
            ownPhone={seat.ownPhone}
            trouble={trouble}
            onPhone={(key, counts) => void seat.setPhone(key, counts)}
            onNotThat={(key) => setNotThat((before) => new Set(before).add(key))}
            onClose={() => void seat.close()}
          />
          <SeatMore event={event} path={path} phones={state.phones} changing={seat.changing} isOver={isOver || state.phase === "closed"} onPhone={(key, counts) => void seat.setPhone(key, counts)} />
        </>
      );
    default:
      return (
        <>
          <DealScene
            tone={tone}
            look={look}
            event={event.name}
            isle={isle}
            deal={deal}
            isHalf={scene === "half"}
            isLooking={scene === "half" && !isKnown}
            isUnsaved={seat.isUnsaved}
            trouble={trouble}
            // La noche sale del botón: lo primero que hace ponerla es cambiar de escena.
            onDeposit={(button) => void wave(() => void seat.deposit(), button)}
          />
          <DealMore event={event} deal={deal} />
        </>
      );
  }
}
