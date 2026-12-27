"use client";
// El foco no se pierde nunca: cuando una ficha se cierra vuelve al botón que la abrió, cuando falta algo va a ese campo, y
// si lo que se tocó deja de ser un botón pasa a lo que puso.
import { useEffect, useRef, type RefObject } from "react";
import { openerId, type CardId, type Notice } from "./state.ts";

export const focusOn = (id: string) => document.getElementById(id)?.focus({ preventScroll: true });

/** Lo que tenía el foco se fue de la pantalla. Quien ya tocó otra cosa se queda donde está. */
const isFocusLost = () => document.activeElement === document.body;

export function useFocusCare(stage: RefObject<HTMLElement | null>, card: CardId | null, notice: Notice | null): void {
  const wasOpen = useRef<CardId | null>(null);
  useEffect(() => {
    const closed = wasOpen.current;
    wasOpen.current = card;
    if (closed && !card && isFocusLost()) focusOn(openerId(closed));
  }, [card]);
  useEffect(() => {
    if (notice?.kind === "missing") stage.current?.querySelector<HTMLElement>("[data-asked]")?.focus();
    // La brújula que puso el último lugar ya no tiene qué sugerir, y deja de ser un botón.
    if (notice?.kind === "placed" && isFocusLost()) focusOn(openerId(notice.place));
  }, [stage, notice]);
}
