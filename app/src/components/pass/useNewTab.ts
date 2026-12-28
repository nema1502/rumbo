"use client";
// Dónde se abre lo que sale de la credencial. En otra pestaña, así ella queda abierta: es la que se va a leer. Menos en dos casos, en
// que todo sigue en esta misma: adentro de otra app, donde puede no haber otra pestaña y el toque no haría nada; y donde el
// navegador no guarda nada, porque desde la otra pestaña no se sabría a qué credencial volver.
import { useEffect, useState } from "react";
import { browserStore, keeps } from "@/lib/browser-store.ts";
import { insideAnotherApp } from "@/lib/voto/navegador.ts";

/** Lo que va en el `target` del enlace. */
export function useNewTab(): "_blank" | undefined {
  const [isOnlyTab, setOnlyTab] = useState(false);
  useEffect(() => setOnlyTab(insideAnotherApp(navigator.userAgent, matchMedia("(display-mode: standalone)").matches) || !keeps(browserStore())), []);
  return isOnlyTab ? undefined : "_blank";
}
