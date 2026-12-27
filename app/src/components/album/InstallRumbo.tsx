"use client";
// Instalar Rumbo en el celular: su ícono cae en la pantalla de inicio. El botón sale solo si el navegador lo ofrece (Chrome y los
// que se le parecen). El iPhone no avisa, así que ahí van los dos toques que hacen falta. Ya instalado, nada.
import { useEffect, useState } from "react";
import { LogoRumbo } from "@/components/Marca.tsx";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import "./install.css";

/** El aviso del navegador de que la página se puede instalar. TypeScript todavía no lo trae. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export function InstallRumbo() {
  const t = useT();
  const [offer, setOffer] = useState<InstallPromptEvent | null>(null);
  const [isIphone, setIphone] = useState(false);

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

  if (!offer && !isIphone) return null;
  // El navegador deja preguntar una sola vez por aviso: después de tocar, el botón se va.
  const install = () => {
    setOffer(null);
    void offer?.prompt();
  };
  return (
    <section className="install">
      <HomeScreen />
      <div className="install-words">
        <h2>{t("instalar.titulo")}</h2>
        {offer ? (
          <Boton onClick={install}>{t("instalar.boton")}</Boton>
        ) : (
          <ol>
            <li>
              <Icon name="share" />
              {t("instalar.compartir")}
            </li>
            <li>
              <Icon name="plus" />
              {t("instalar.agregar")}
            </li>
          </ol>
        )}
      </div>
    </section>
  );
}

/** Los lugares que ocupan las otras aplicaciones, y el de Rumbo. */
const [APPS, OURS] = [12, 7];

function HomeScreen() {
  return (
    <div className="install-phone" aria-hidden="true">
      {Array.from({ length: APPS }, (_, i) =>
        i === OURS ? (
          <span key={i} className="install-icon sello-cae">
            <LogoRumbo />
          </span>
        ) : (
          <i key={i} />
        ),
      )}
    </div>
  );
}
