"use client";
// Al abrir, los lugares caen de a uno sobre la isla: se ve cómo se arma. Después, lo que se pone cae en el momento.
import { useEffect, useMemo, useState } from "react";
import type { OptionalPlaceId } from "@/world/types.ts";

/** Un respiro para que se vea la isla vacía, y después uno atrás del otro. */
const FIRST_MS = 420;
const EACH_MS = 170;

const wantsStill = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Los lugares que ya cayeron. Con `isShow` en falso, o si se pidió menos movimiento, están todos desde el principio. */
export function useLanding(places: readonly OptionalPlaceId[], isShow: boolean): readonly OptionalPlaceId[] {
  const [landed, setLanded] = useState(() => (isShow && !wantsStill() ? 0 : Infinity));
  useEffect(() => {
    if (landed === Infinity) return;
    if (landed >= places.length) return setLanded(Infinity);
    const timer = setTimeout(() => setLanded(landed + 1), landed === 0 ? FIRST_MS : EACH_MS);
    return () => clearTimeout(timer);
  }, [landed, places.length]);
  return useMemo(() => places.slice(0, landed), [places, landed]);
}
