"use client";
// El lugar de quien auspicia, del lado de la pantalla: qué se está haciendo, cómo va el evento y qué no se pudo. Las llaves, las firmas y
// la red están en lib/sponsor/event.ts; en qué escena va, en seat-view.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { isStill, tick, wave } from "@/components/scene/camera.ts";
import { createEventSponsor, SponsorFailed, type EventSponsor, type EventSponsorView } from "@/lib/sponsor/event.ts";
import type { Deal, EventSponsorState } from "@/lib/sponsor/types.ts";
import { troubleOf, type SeatTrouble } from "./seat-view.ts";

/** Lo que se queda a la vista el aro cerrado, con la plata ya adentro, antes de que amanezca. */
const LANDED_MS = 700;
const NOTHING_YET: EventSponsorView = { state: null, doing: null, changing: null, isUnsaved: false };
/** Cada cuánto se mira cómo va: la gente cae en su moneda mientras se la está mirando. Mientras se la suma, más seguido. */
const LOOK_MS = 4_000;
const COUNTING_LOOK_MS = 1_500;
/** Si en este rato no se sumó a nadie, se deja de decir que se está sumando: se reintenta solo, y va a aparecer igual. */
const COUNTING_MS = 45_000;

export interface SeatOptions {
  token: string;
  eventId: string;
  deal: Deal;
  /** Lo que trajo la página: vale hasta que contesta el servidor. */
  first: EventSponsorState;
}

export function useSeat({ token, eventId, deal, first }: SeatOptions) {
  const sponsor = useRef<EventSponsor>(null);
  const [view, setView] = useState(NOTHING_YET);
  const [isKnown, setKnown] = useState(false);
  /** La plata acaba de entrar, y se cierra el aro. */
  const [hasLanded, setLanded] = useState(false);
  /** Quien organiza cortó el enlace con la página abierta. */
  const [isCut, setCut] = useState(false);
  const [trouble, setTrouble] = useState<SeatTrouble | null>(null);
  const [isClosing, setClosing] = useState(false);
  /** La llave con la que este mismo celular lee en la puerta, si la atiende. */
  const [ownPhone, setOwnPhone] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** Con un celular recién autorizado se suma a quienes ya había leído: cuánta gente contaba antes. */
  const [countingFrom, setCountingFrom] = useState<number | null>(null);

  useEffect(() => {
    let isIn = false;
    let isDawning = false;
    const own = createEventSponsor({
      token,
      eventId,
      deal,
      onChange(next) {
        if (sponsor.current !== own) return;
        // Con la plata adentro se cierra el aro y amanece, desde la moneda. Lo que cambie mientras tanto no lo corta: se dibuja con él.
        const coin = !isIn && next.state?.phase === "open" ? document.querySelector(".seat-coin") : null;
        isIn = next.state?.phase === "open";
        if (coin) {
          isDawning = true;
          setLanded(true);
          tick([10, 50, 20]);
          const dawn = () => {
            isDawning = false;
            setView(own.view);
          };
          setTimeout(() => sponsor.current === own && void wave(dawn, coin), isStill() ? 0 : LANDED_MS);
        } else if (!isDawning) setView(next);
      },
    });
    sponsor.current = own;
    const isHere = () => sponsor.current === own;
    void own.resume().catch(() => false).then(() => isHere() && setKnown(true));
    void own.warmUp();
    void own.ownDoorPhone().then((key) => isHere() && setOwnPhone(key), () => undefined);
    return () => {
      sponsor.current = null;
    };
  }, [token, eventId, deal]);

  const state = view.state ?? first;
  const isBusy = view.doing !== null || view.changing !== null || isClosing;
  const isWatching = state.isMine && state.phase === "open" && !isBusy;
  const isCounting = countingFrom !== null && (state.numbers?.people ?? 0) <= countingFrom;
  useEffect(() => {
    if (countingFrom === null) return;
    const timer = setTimeout(() => setCountingFrom(null), COUNTING_MS);
    return () => clearTimeout(timer);
  }, [countingFrom]);
  useEffect(() => {
    if (!isWatching) return;
    let isLooking = false;
    const timer = setInterval(async () => {
      setNow(Date.now());
      if (document.hidden || isLooking) return;
      isLooking = true;
      // Sin señal quedan los últimos números que se leyeron.
      await sponsor.current?.refresh().catch(() => undefined);
      isLooking = false;
    }, isCounting ? COUNTING_LOOK_MS : LOOK_MS);
    return () => clearInterval(timer);
  }, [isWatching, isCounting]);

  /** Hace algo y, si no se pudo, dice qué. Repetirlo sigue desde donde quedó: nunca pone la plata dos veces. */
  const attempt = useCallback(
    async (what: (own: EventSponsor) => Promise<unknown>, closing = false): Promise<void> => {
      const own = sponsor.current;
      if (!own) return;
      setTrouble(null);
      try {
        await what(own);
        setKnown(true);
      } catch (error) {
        const reason = error instanceof SponsorFailed ? error.error : "network";
        const isIn = own.view.state?.phase === "open";
        // Cerró la puerta, o quien organiza cortó el enlace. Con la plata puesta ya no se puede cortar.
        if (reason === "closed" && (isIn || deal.closesAt * 1000 <= Date.now())) setNow(Math.max(Date.now(), deal.closesAt * 1000));
        else if (reason === "closed") setCut(true);
        // Si lo tomó otro celular, el estado que contestó ya lo dice.
        else if (reason === "taken") setKnown(true);
        else setTrouble(troubleOf(reason, closing));
      }
    },
    [deal],
  );

  return {
    state,
    doing: view.doing,
    hasLanded,
    changing: view.changing,
    isUnsaved: view.isUnsaved,
    isKnown,
    isCut,
    isClosing,
    isCounting,
    isOver: deal.closesAt * 1000 <= now,
    trouble,
    ownPhone,
    deposit() {
      // Que no borre la llave cuando le falte lugar. Si dice que no, queda como estaba.
      void navigator.storage?.persist?.().catch(() => undefined);
      return attempt((own) => own.deposit());
    },
    setPhone: (key: string, counts: boolean) =>
      attempt(async (own) => {
        const { waiting, numbers } = state;
        await own.setPhone(key, counts);
        if (counts && waiting > 0) setCountingFrom(numbers?.people ?? 0);
      }),
    async close() {
      setClosing(true);
      await attempt((own) => own.close(), true);
      setClosing(false);
    },
  };
}

export type Seat = ReturnType<typeof useSeat>;
