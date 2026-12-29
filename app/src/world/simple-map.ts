// El mapa simple: la isla dibujada (FlatMap.tsx), sin bajar el motor en tres dimensiones ni sus mundos. Se elige con un toque y queda
// elegido en este aparato: no es del evento, así que quien lo mira desde otro la ve como quiera.
//
// Viene puesto donde el motor sería un castigo: con el ahorro de datos prendido, en un celular con poca memoria, o donde ya se lo probó
// y no llegó. Esto último solo al armar, que es donde se lo puede cambiar: la pared prueba el motor cada vez que se abre, porque la
// computadora que se trabó armando un martes es la misma que proyecta el sábado. Quien prefiere el otro lo cambia, y desde ahí manda lo
// que eligió.
import { useSyncExternalStore } from "react";
import { browserStore } from "../lib/browser-store.ts";
import type { WorldProps } from "./types.ts";

type Mode = WorldProps["mode"];

const CHOICE = "rumbo.mapa";
/** Cuándo se trabó, en milisegundos. Pudo ser un mal momento de la máquina: a la semana se lo prueba otra vez. */
const STRUGGLED = "rumbo.mapa.noLlega";
const FORGET_MS = 7 * 24 * 3600_000;

/** En gigas. El navegador lo dice redondeado: uno de tres también es 2. Un iPhone no lo dice, y ahí se sabe recién al probar el motor. */
const LITTLE_MEMORY = 2;

type Phone = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

/** La persona pidió gastar pocos datos en su equipo. */
export const savesData = (): boolean => (navigator as Phone).connection?.saveData === true;
const hasLittleMemory = (): boolean => ((navigator as Phone).deviceMemory ?? Infinity) <= LITTLE_MEMORY;

/** Lo que se eligió en esta página. Si el navegador no deja guardar nada, vale hasta que se la cierre. */
const now = new Map<string, string>();
const listeners = new Set<() => void>();

function recall(key: string): string | null {
  try {
    return now.get(key) ?? browserStore()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function keep(key: string, value: string): void {
  now.set(key, value);
  try {
    browserStore()?.setItem(key, value);
  } catch {
    /* en una ventana privada vale para esta vez */
  }
  for (const tell of listeners) tell();
}

const hasStruggled = (): boolean => Math.abs(Date.now() - Number(recall(STRUGGLED))) < FORGET_MS;

export function isMapSimple(mode: Mode = "build"): boolean {
  const choice = recall(CHOICE);
  if (choice === "simple" || choice === "3d") return choice === "simple";
  return savesData() || hasLittleMemory() || (mode === "build" && hasStruggled());
}

export const chooseSimpleMap = (isSimple: boolean): void => keep(CHOICE, isSimple ? "simple" : "3d");

/** El motor se probó acá, armando, y no llegó: la próxima vez no se lo baja. */
export const noteStruggle = (): void => keep(STRUGGLED, String(Date.now()));

function listen(tell: () => void): () => void {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** Si la isla va dibujada. El servidor no sabe qué aparato es: el dibujo que él manda le sirve a cualquiera. */
export const useSimpleMap = (mode?: Mode): boolean => useSyncExternalStore(listen, () => isMapSimple(mode), () => false);
