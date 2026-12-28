"use client";
// Lo que paga el auspicio porque esta persona vino: una moneda que sale de la fuente de la isla y cae sobre su cabeza, con el monto de
// verdad. Se anima solo cuando acaba de pasar. Después queda ahí, y lleva a la página del auspicio.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { isStill } from "@/components/scene/camera.ts";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { CountedVisit } from "@/server/presencia/puerta.ts";
import { useNewTab } from "./useNewTab.ts";

/** Un respiro después de que la persona pisó y se prendieron sus luces: la plata va al final. pass.css cuenta lo mismo. */
const WAITS_MS = 400;
const FLIGHT_MS = 1050;
/** Cuánto sube por encima de donde va a caer, en píxeles, y en qué parte del viaje está arriba de todo. */
const RISES = 130;
const TOP_AT = 0.42;

interface SponsorCoinProps {
  visit: CountedVisit;
  /** Acaba de contar, con la credencial abierta. */
  isNew: boolean;
  /** La fuente de la isla. */
  fountain: RefObject<HTMLElement | null>;
  /** Va a la página del auspicio. */
  onLeave: () => void;
}

export function SponsorCoin({ visit, isNew, fountain, onLeave }: SponsorCoinProps) {
  const t = useT();
  const newTab = useNewTab();
  const amount = formatAmount(useLang(), visit.perPerson);
  const coin = useRef<HTMLElement>(null);
  const startsNew = useRef(isNew);

  useLayoutEffect(() => {
    const [from, to] = [fountain.current?.getBoundingClientRect(), coin.current?.getBoundingClientRect()];
    if (!startsNew.current || !from || !to || isStill()) return;
    startsNew.current = false;
    const away = { x: from.x + from.width / 2 - (to.x + to.width / 2), y: from.y + from.height / 2 - (to.y + to.height / 2) };
    const top = Math.min(away.y, 0) - RISES;
    coin.current?.animate(
      [
        { transform: `translate(${away.x}px, ${away.y}px) scale(0.35) rotateY(0deg)`, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
        { transform: `translate(${away.x * 0.4}px, ${top}px) scale(1.25) rotateY(720deg)`, easing: "cubic-bezier(0.6, 0, 0.9, 0.5)", offset: TOP_AT },
        { transform: "none", easing: "ease-out", offset: 0.78 },
        { transform: "translateY(-16px)", easing: "ease-in", offset: 0.88 },
        { transform: "none" },
      ],
      { duration: FLIGHT_MS, delay: WAITS_MS, fill: "backwards" },
    );
  }, [fountain]);

  return (
    <a className="pass-coin" data-new={isNew || undefined} href={visit.path} target={newTab} rel="noopener" onClick={onLeave} aria-label={t("pase.moneda.aria", { monto: amount })}>
      <b ref={coin} data-dato>
        +{amount}
      </b>
      <span>{t("pase.moneda")}</span>
    </a>
  );
}
