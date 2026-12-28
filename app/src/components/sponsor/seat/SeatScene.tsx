"use client";
// El lugar de quien auspicia, con la plata puesta: cuánta gente contó, cada una parada en una moneda suya, y cuánto le vuelve, en vivo. Y una
// sola cosa para hacer: autorizar el celular de la puerta que pide contar, pedir lo que sobra cuando termina, o mirar la página pública.
import { useEffect, useRef } from "react";
import { Big } from "@/components/aura/Big.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Aviso, Boton, BotonEnlace } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { Deal, EventSponsorState } from "@/lib/sponsor/types.ts";
import type { WorldLook } from "@/world/types.ts";
import { Ground } from "../Ground.tsx";
import { Money } from "../Money.tsx";
import { PaidCrowd } from "../PaidCrowd.tsx";
import { drawnCrowd } from "../pool-view.ts";
import { Truth } from "../Truth.tsx";
import { DoorPhoneAsk } from "./DoorPhoneAsk.tsx";
import type { SeatGesture, SeatTrouble } from "./seat-view.ts";
import "../pool.css";
import "../sponsor-scene.css";
import "./seat.css";

interface SeatSceneProps {
  look: WorldLook;
  event: string;
  deal: Deal;
  state: EventSponsorState;
  gesture: SeatGesture;
  isKnown: boolean;
  isOver: boolean;
  isClosing: boolean;
  /** El celular de la puerta que se está autorizando o retirando. */
  changing: string | null;
  ownPhone: string | null;
  trouble: SeatTrouble | null;
  onPhone: (key: string, counts: boolean) => void;
  onNotThat: (key: string) => void;
  onClose: () => void;
}

const LABELS = { paid: "auspicia.lugar.pagaste", paying: "auspicia.lugar.pagando", back: "auspicia.lugar.vuelve", wentBack: "auspicia.lugar.volvio" };

export function SeatScene({ look, event, deal, state, gesture, isKnown, isOver, isClosing, changing, ownPhone, trouble, onPhone, onNotThat, onClose }: SeatSceneProps) {
  const t = useT();
  const lang = useLang();
  const perPerson = Number(deal.perPerson);
  const isClosed = state.phase === "closed";
  // Si Stellar no contestó todavía, la plata que se puso está entera: es lo único que se sabe.
  const numbers = state.numbers ?? { people: 0, maxPeople: deal.maxPeople, released: 0, pending: 0, refund: state.deposit, closed: isClosed };
  const title = useRef<HTMLHeadingElement>(null);
  const asked = gesture.kind === "phone" ? gesture.phone : null;
  // Lo que se tocó ya no está: el foco no se pierde, pasa al título.
  useEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, [gesture.kind, asked?.key]);
  const isWaiting = isKnown && !isClosed && !isOver && state.phones.every(({ status }) => status !== "active");
  const action = (
    <>
      {trouble && <Aviso tono="alerta">{t(`auspicia.falla.${trouble}`)}</Aviso>}
      {asked ? (
        <DoorPhoneAsk
          key={asked.key}
          letters={asked.letters}
          isOwn={asked.key === ownPhone}
          isChanging={changing === asked.key}
          onCount={() => changing === null && onPhone(asked.key, true)}
          onNotThat={() => onNotThat(asked.key)}
        />
      ) : gesture.kind === "close" ? (
        <Boton onClick={() => !isClosing && onClose()} aria-disabled={isClosing || undefined} aria-busy={isClosing || undefined}>
          {t(isClosing ? "auspicia.lugar.volviendo" : "auspicia.lugar.recuperar")}
        </Boton>
      ) : (
        <BotonEnlace href={`${state.path}#comprobar`} prefetch={false}>
          {t("auspicia.lugar.comprobar")}
        </BotonEnlace>
      )}
    </>
  );
  return (
    <Scene tone="day" look={look} className="sponsor-scene pool seat" action={action}>
      <SceneBar event={event} />
      <h1 className="oculto-visual" ref={title} tabIndex={-1}>
        {t("auspicia.titulo")}, {event}
      </h1>
      {/* Aparece solo, sin que nadie toque nada: a quien no lo ve también le avisa. */}
      <p className="oculto-visual" aria-live="polite">
        {asked && `${t(asked.key === ownPhone ? "auspicia.puerta.propio" : "auspicia.puerta.pregunta")} ${[...asked.letters].join(" ")}`}
      </p>
      {/* Se actualiza solo: a quien no lo ve, le avisa que cambió la cuenta. */}
      <div className="pool-count" aria-live="polite" aria-atomic="true">
        <Big value={numbers.people} label={t(numbers.people === 1 ? "pozo.contada" : "pozo.contadas")} />
      </div>
      <div className="sponsor-floor">
        <Ground />
        <PaidCrowd crowd={drawnCrowd({ ...numbers, perPerson })} amount={formatAmount(lang, perPerson)} isClosed={isClosed} />
        <Money t={t} lang={lang} pool={{ ...numbers, closed: isClosed }} labels={LABELS} />
      </div>
      <Truth>
        {isOver && !isClosed ? `${t("auspicia.lugar.termino")} ` : gesture.kind === "check" && isWaiting ? `${t("auspicia.lugar.nadie")} ` : ""}
        {t("auspicia.lugar.prueba")}
      </Truth>
    </Scene>
  );
}
