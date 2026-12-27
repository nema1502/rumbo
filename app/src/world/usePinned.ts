// Pega un elemento de la página a un punto de la isla, para que lo siga mientras la cámara se mueve. Sin motor no hace nada.
import { useEffect, useRef, type RefObject } from "react";
import type { PlaceId } from "./types.ts";

/** Un lugar, o el número de una columna del resultado. Con null se suelta. */
export type Pin = (target: PlaceId | number, element: HTMLElement | null) => void;

export function usePinned<E extends HTMLElement>(pin: Pin | undefined, target: PlaceId | number): RefObject<E | null> {
  const element = useRef<E>(null);
  useEffect(() => {
    pin?.(target, element.current);
    return () => pin?.(target, null);
  }, [pin, target]);
  return element;
}
