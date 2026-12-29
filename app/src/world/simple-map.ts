// El mapa simple: la isla dibujada (FlatMap.tsx), sin bajar el motor en tres dimensiones ni sus mundos. Se elige con un toque y queda
// elegido en este aparato: no es del evento, así que quien lo mira desde otro la ve como quiera.
//
// Viene puesto donde el motor sería un castigo: con el ahorro de datos prendido, en un celular con poca memoria, o donde ya se lo probó
// y no llegó. Quien prefiere el otro lo cambia, y desde ahí manda lo que eligió.
import { useSyncExternalStore } from "react";
import { browserStore } from "../lib/browser-store.ts";

const CHOICE = "rumbo.mapa";
const STRUGGLED = "rumbo.mapa.noLlega";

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

export function isMapSimple(): boolean {
  const choice = recall(CHOICE);
  if (choice === "simple" || choice === "3d") return choice === "simple";
  return savesData() || hasLittleMemory() || recall(STRUGGLED) !== null;
}

export const chooseSimpleMap = (isSimple: boolean): void => keep(CHOICE, isSimple ? "simple" : "3d");

/** El motor se probó acá y no llegó: la próxima vez no se lo baja. */
export const noteStruggle = (): void => keep(STRUGGLED, "1");

function listen(tell: () => void): () => void {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** Si la isla va dibujada. El servidor no sabe qué aparato es: el dibujo que él manda le sirve a cualquiera. */
export const useSimpleMap = (): boolean => useSyncExternalStore(listen, isMapSimple, () => false);
