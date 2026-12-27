"use client";
// Instalar Rumbo en el celular. El botón sale solo si el navegador lo ofrece (Chrome y los que se le parecen). El iPhone
// no avisa: ahí va una línea que dice cómo. Ya instalado, nada.
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { Boton } from "./ui.tsx";

/** El aviso del navegador de que la página se puede instalar. TypeScript todavía no lo trae. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export function InstalarRumbo() {
  const t = useT();
  const [offer, setOffer] = useState<InstallPromptEvent | null>(null);
  const [iphone, setIphone] = useState(false);

  useEffect(() => {
    const keep = (event: Event) => {
      event.preventDefault();
      setOffer(event as InstallPromptEvent);
    };
    const done = () => setOffer(null);
    addEventListener("beforeinstallprompt", keep);
    addEventListener("appinstalled", done);
    setIphone(/iPhone|iPad/.test(navigator.userAgent) && !matchMedia("(display-mode: standalone)").matches);
    return () => {
      removeEventListener("beforeinstallprompt", keep);
      removeEventListener("appinstalled", done);
    };
  }, []);

  if (offer) {
    // El navegador deja preguntar una sola vez por aviso: después de tocar, el botón se va.
    const install = () => {
      setOffer(null);
      void offer.prompt();
    };
    return (
      <Boton variante="secundario" onClick={install}>
        {t("instalar.boton")}
      </Boton>
    );
  }
  return iphone ? <p className="chico">{t("instalar.iphone")}</p> : null;
}
