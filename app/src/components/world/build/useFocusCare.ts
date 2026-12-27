"use client";
// El foco no se pierde nunca: cuando una ficha se cierra vuelve al botón que la abrió, y cuando falta algo va a ese campo.
import { useEffect, useRef, type RefObject } from "react";
import { openerId, type CardId, type Notice } from "./state.ts";

export function useFocusCare(stage: RefObject<HTMLElement | null>, card: CardId | null, notice: Notice | null): void {
  const wasOpen = useRef<CardId | null>(null);
  useEffect(() => {
    const closed = wasOpen.current;
    wasOpen.current = card;
    // Solo si el foco se fue con la ficha: quien ya tocó otra cosa se queda donde está.
    if (closed && !card && document.activeElement === document.body) document.getElementById(openerId(closed))?.focus({ preventScroll: true });
  }, [card]);
  useEffect(() => {
    if (notice?.kind === "missing") stage.current?.querySelector<HTMLElement>("[data-asked]")?.focus();
  }, [stage, notice]);
}
