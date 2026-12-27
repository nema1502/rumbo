"use client";
// Las luces del aro se prenden de a una, para que se vea cada una: quien vuelve con la puerta y la mesa hechas ve prenderse primero
// la puerta y después la mesa. Las que ya estaban prendidas al abrir la credencial no se festejan.
import { useEffect, useState } from "react";
import type { Light } from "./day.ts";

/** La primera se prende apenas pisa el puente, y las demás de a una. */
const FIRST_MS = 60;
const EACH_MS = 760;
/** Al abrir, el navegador recuerda lo suyo y las tarjetas de abajo cuentan lo que saben: ese primer rato es ponerse al día. */
const SETTLING_MS = 1500;

const litIn = (lights: readonly Light[]): number[] => lights.flatMap((light, i) => (light === "on" ? [i] : []));

interface ShownLights {
  lights: readonly Light[];
  /** La que se está por prender. */
  rising: number | null;
}

/** `canLight`: mientras la persona cruza el puente, las luces esperan. */
export function useLights(now: readonly Light[], canLight: boolean): ShownLights {
  /** Las que ya se mostraron. Con "all", todas: la credencial se acaba de abrir. */
  const [seen, setSeen] = useState<readonly number[] | "all">(canLight ? "all" : []);
  const [isSettled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLING_MS);
    return () => clearTimeout(timer);
  }, []);
  if (isSettled && seen === "all") setSeen(litIn(now));

  const isFresh = (i: number) => seen !== "all" && !seen.includes(i);
  const next = litIn(now).find(isFresh);
  const rising = canLight && next !== undefined ? next : null;
  useEffect(() => {
    if (rising === null) return;
    const timer = setTimeout(() => setSeen((before) => (before === "all" ? before : [...before, rising])), rising === 0 ? FIRST_MS : EACH_MS);
    return () => clearTimeout(timer);
  }, [rising]);

  return { lights: now.map((light, i) => (light === "on" && isFresh(i) ? "next" : light)), rising };
}
