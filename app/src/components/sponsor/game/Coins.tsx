"use client";
// Las monedas del juego. Cada una está en un lugar (su mano, el frasco, quien organiza) y, cuando cambia, vuela desde donde se la vio
// por última vez: es siempre la misma moneda.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { isStill, tick } from "@/components/scene/camera.ts";
import type { PlacedCoin } from "./steps.ts";

/** Dónde estaba cada moneda antes de cambiar de lugar. */
export type Flights = RefObject<Map<number, DOMRect>>;

const FLIGHT_MS = 860;
/** Lo que espera cada una a la de adelante: se las cuenta con el oído de la mano. */
const APART_MS = 130;
/** Cuánto sube por encima del punto más alto del viaje, en píxeles, y en qué parte del viaje está arriba de todo. */
const RISES = 90;
const TOP_AT = 0.44;

function fly(coin: HTMLElement, from: DOMRect, order: number): Animation | null {
  const to = coin.getBoundingClientRect();
  const away = { x: from.x + from.width / 2 - (to.x + to.width / 2), y: from.y + from.height / 2 - (to.y + to.height / 2) };
  if (!to.width || Math.hypot(away.x, away.y) < 1) return null;
  const grows = from.width / to.width;
  const top = Math.min(away.y, 0) - RISES;
  const flight = coin.animate(
    [
      { transform: `translate(${away.x}px, ${away.y}px) scale(${grows})`, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
      { transform: `translate(${away.x * 0.42}px, ${top}px) scale(${Math.max(1, grows) * 1.12}) rotateY(540deg)`, easing: "cubic-bezier(0.6, 0, 0.9, 0.5)", offset: TOP_AT },
      { transform: "rotateY(720deg)", easing: "ease-out", offset: 0.8 },
      { transform: "translateY(-12px) rotateY(720deg)", easing: "ease-in", offset: 0.9 },
      { transform: "rotateY(720deg)" },
    ],
    { duration: FLIGHT_MS, delay: order * APART_MS, fill: "backwards" },
  );
  flight.finished.then(() => tick(9), () => undefined);
  return flight;
}

interface CoinProps {
  coin: PlacedCoin;
  /** Su turno, si salen varias juntas. */
  order?: number;
  flights: Flights;
}

export function Coin({ coin: { id, isFirm }, order = 0, flights }: CoinProps) {
  const element = useRef<HTMLElement>(null);
  const turn = useRef(order);
  useLayoutEffect(() => {
    const coin = element.current as HTMLElement;
    const seen = flights.current;
    const from = seen.get(id);
    const flight = from && !isStill() ? fly(coin, from, turn.current) : null;
    return () => {
      seen.set(id, coin.getBoundingClientRect());
      flight?.cancel();
    };
  }, [id, flights]);
  return (
    <i ref={element} className="game-coin" data-coin={id} data-firm={isFirm || undefined}>
      <b>1</b>
    </i>
  );
}
