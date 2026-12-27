"use client";
// Al abrir, los lugares caen de a uno sobre la isla: se ve cómo se arma. Caen una sola vez, en lo que se va a quedar mirando:
// esperan a que el motor esté, y si se demora caen en el dibujo. Después, lo que se pone cae en el momento.
import { useEffect, useMemo, useState } from "react";
import type { OptionalPlaceId } from "@/world/types.ts";

/** Un respiro para que se vea la isla vacía, y después uno atrás del otro. */
const FIRST_MS = 420;
const EACH_MS = 170;
/** Lo que se espera al motor. Más que esto, mirar una isla vacía aburre. */
const PATIENCE_MS = 2500;

const wantsStill = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Los lugares que ya cayeron. `isSettled` es que la isla ya se ve como se va a ver. Con `isShow` en falso, o si se pidió menos
 * movimiento, están todos desde el principio.
 */
export function useLanding(places: readonly OptionalPlaceId[], isShow: boolean, isSettled: boolean): readonly OptionalPlaceId[] {
  const [landed, setLanded] = useState(() => (isShow && !wantsStill() ? 0 : Infinity));
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  const canStart = isSettled || isLate;
  useEffect(() => {
    if (landed === Infinity || !canStart) return;
    if (landed >= places.length) return setLanded(Infinity);
    const timer = setTimeout(() => setLanded(landed + 1), landed === 0 ? FIRST_MS : EACH_MS);
    return () => clearTimeout(timer);
  }, [landed, canStart, places.length]);
  return useMemo(() => places.slice(0, landed), [places, landed]);
}
