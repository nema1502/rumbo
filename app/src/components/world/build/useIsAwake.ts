"use client";
// Si la página ya despertó en el navegador. En el servidor y en la primera pintada es que no: lo que se dibuja con lo que
// guarda esta pestaña tiene que esperar, o el servidor y el navegador dibujarían cosas distintas.
import { useSyncExternalStore } from "react";

const never = () => () => {};

export function useIsAwake(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
