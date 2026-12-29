"use client";
// El lugar de quien auspicia, con la plata puesta: cuánta gente contó, cada una parada en una moneda suya, y cuánto le vuelve, en vivo. Y una
// sola cosa para hacer: autorizar el celular de la puerta que pide contar, pedir lo que sobra cuando termina, o mirar la página pública.
// Cerrado, lo que manda es lo que volvió.
import { useEffect, useRef, useState } from "react";
import { Big } from "@/components/scene/Big.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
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
import { Reload } from "./Reload.tsx";
import { isSwapped, type SeatGesture, type SeatTrouble } from "./seat-view.ts";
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
  /** Se está sumando a quienes ya había leído un celular recién autorizado. */
  isCounting: boolean;
  /** El celular de la puerta que se está autorizando o retirando. */
  changing: string | null;
  ownPhone: string | null;
  trouble: SeatTrouble | null;
  onPhone: (key: string, counts: boolean) => void;
  onNotThat: (key: string) => void;
  onClose: () => void;
}

/** Por qué salió lo que se pagó. Sin nadie, solo puede ser el anticipo. */
const paidKey = ({ people, released }: { people: number; released: number }): string =>
  people > 1 ? "auspicia.lugar.pagastePor" : people === 1 ? "auspicia.lugar.pagastePorUna" : released > 0 ? "auspicia.lugar.pagasteAnticipo" : "auspicia.lugar.nadieConto";

const LABELS = { paid: "auspicia.lugar.pagaste", paying: "auspicia.lugar.pagando", back: "auspicia.lugar.vuelve", wentBack: "auspicia.lugar.volvio" };

export function SeatScene({ look, event, deal, state, gesture, isKnown, isOver, isClosing, isCounting, changing, ownPhone, trouble, onPhone, onNotThat, onClose }: SeatSceneProps) {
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
  const compared = useRef<string | null>(null);
  const [swapped, setSwapped] = useState<string | null>(null);
  useEffect(() => {
    if (!asked) return;
    if (isSwapped(compared.current, asked.key, state.phones)) setSwapped(asked.key);
    compared.current = asked.key;
  }, [asked, state.phones]);
  /** Lo que está pasando, si no se ve solo. */
  const news = (): string | null => {
    if (isClosed) return null;
    if (isOver) return t("auspicia.lugar.termino");
    if (asked) return state.waiting > 0 ? t("auspicia.puerta.esperan", { n: state.waiting }) : null;
    if (numbers.people >= numbers.maxPeople) return t("auspicia.lugar.completo");
    if (isCounting) return t("auspicia.lugar.sumando");
    return isKnown && state.phones.length === 0 ? t("auspicia.lugar.nadie") : null;
  };
  const action = (
    <>
      {trouble && <Aviso tono="alerta">{t(`auspicia.falla.${trouble}`)}</Aviso>}
      {trouble === "changed" ? (
        <Reload />
      ) : asked ? (
        <DoorPhoneAsk
          key={asked.key}
          letters={asked.letters}
          isOwn={asked.key === ownPhone}
          isSwapped={asked.key === swapped}
          isChanging={changing === asked.key}
          onCount={() => changing === null && onPhone(asked.key, true)}
          onNotThat={() => onNotThat(asked.key)}
        />
      ) : gesture.kind === "close" ? (
        <Boton onClick={() => !isClosing && onClose()} aria-busy={isClosing || undefined}>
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
        {isClosed ? <Big value={numbers.refund} lead={t("auspicia.lugar.volvio")} label="USDC" /> : <Big value={numbers.people} label={t(numbers.people === 1 ? "pozo.contada" : "pozo.contadas")} />}
      </div>
      <div className="sponsor-floor">
        <Ground />
        <PaidCrowd crowd={drawnCrowd({ ...numbers, perPerson })} amount={formatAmount(lang, perPerson)} isClosed={isClosed} />
        {/* Mientras un celular espera, los números de la plata le dejan el lugar. */}
        {isClosed && <p className="seat-paid">{t(paidKey(numbers), { monto: formatAmount(lang, numbers.released), n: formatAmount(lang, numbers.people) })}</p>}
        {!isClosed && !asked && <Money t={t} lang={lang} pool={numbers} labels={LABELS} />}
      </div>
      <Truth>
        {[news(), t("auspicia.lugar.prueba")].filter(Boolean).join(" ")}
      </Truth>
    </Scene>
  );
}
