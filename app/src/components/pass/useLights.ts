"use client";
// Las luces del aro se prenden de a una y a la vista, para que se vea cada una: quien vuelve con la puerta y la mesa hechas ve
// prenderse primero la puerta y después la mesa. Las que este navegador ya vio prendidas no se festejan: son todas las que estaban al
// abrir la credencial, menos en el evento de muestra, donde se recuerda cuáles eran (lib/luz-credencial.ts).
import { useEffect, useState } from "react";
import { whenWatched } from "@/components/scene/camera.ts";
import type { Light } from "./day.ts";

/** La primera se prende apenas pisa el puente, y las demás de a una. */
const FIRST_MS = 60;
const EACH_MS = 760;
/** Al abrir, el navegador recuerda lo suyo y las tarjetas de abajo cuentan lo que saben: ese primer rato es ponerse al día. */
const SETTLING_MS = 1500;

const litIn = (lights: readonly Light[]): number[] => lights.flatMap((light, i) => (light === "on" ? [i] : []));

interface ShownLights {
  lights: readonly Light[];
  /** Falta que se prenda alguna. */
  isCatchingUp: boolean;
}

/** `canLight`: mientras la persona cruza el puente, las luces esperan. `litBefore`: las que ya vio, si se recuerda cuáles. */
export function useLights(now: readonly Light[], canLight: boolean, litBefore?: readonly number[]): ShownLights {
  /** Las que ya se mostraron. Con "all", todas: la credencial se acaba de abrir. */
  const [seen, setSeen] = useState<readonly number[] | "all">(canLight ? (litBefore ?? "all") : []);
  const [isSettled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLING_MS);
    return () => clearTimeout(timer);
  }, []);
  if (isSettled && seen === "all") setSeen(litIn(now));

  const isFresh = (i: number) => seen !== "all" && !seen.includes(i);
  const next = litIn(now).find(isFresh);
  const rising = canLight ? next : undefined;
  useEffect(() => {
    if (rising === undefined) return;
    return whenWatched(rising === 0 ? FIRST_MS : EACH_MS, () => setSeen((before) => (before === "all" ? before : [...before, rising])));
  }, [rising]);

  if (next === undefined) return { lights: now, isCatchingUp: false };
  // Late una sola, la que se está por prender. Las demás esperan apagadas.
  return { lights: now.map((light, i) => (i === next ? "next" : light === "on" && !isFresh(i) ? "on" : "off")), isCatchingUp: true };
}
