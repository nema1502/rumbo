"use client";
// Qué paradas se acaban de pintar con la credencial abierta, para festejarlas. Lo que ya estaba hecho al abrirla no se
// festeja: lo que se mueve en el camino es lo que pasó recién.
import { useEffect, useRef, useState } from "react";
import type { Stop, StopId } from "./stops.ts";

/** Al abrir, las tarjetas terminan de decir lo suyo (card-news.ts): ese primer rato es ponerse al día. */
const SETTLING_MS = 1500;
/** Cuánto dura el festejo: lo mismo que tardan las animaciones de path.css. */
const FRESH_MS = 1400;

export function useFreshStops(stops: readonly Stop[]): { isAwake: boolean; fresh: readonly StopId[] } {
  const [isAwake, setAwake] = useState(false);
  const [fresh, setFresh] = useState<readonly StopId[]>([]);
  const before = useRef(stops);

  useEffect(() => {
    const timer = setTimeout(() => setAwake(true), SETTLING_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const usedBefore = new Map(before.current.map(({ id, used }) => [id, used]));
    before.current = stops;
    const painted = stops.filter(({ id, used }) => used > (usedBefore.get(id) ?? 0)).map(({ id }) => id);
    if (isAwake && painted.length > 0) setFresh(painted);
  }, [stops, isAwake]);

  useEffect(() => {
    if (fresh.length === 0) return;
    const timer = setTimeout(() => setFresh([]), FRESH_MS);
    return () => clearTimeout(timer);
  }, [fresh]);

  return { isAwake, fresh };
}
