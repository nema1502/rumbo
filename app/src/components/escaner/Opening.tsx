"use client";
// Lo que se ve mientras el puesto se abre: la aguja busca, en el mismo lugar en el que va a estar la mira. Si el código vino en el
// enlace no hay nada que escribir, así que ni el código ni el formulario aparecen. Cuando el puesto llega, la punta de la mira sale
// de donde quedó la aguja y frena arriba (.esc-mira-punta, en scan.css).
import { Dial } from "@/components/scene/Dial.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { useT } from "@/i18n/client.tsx";

/** Al irse, la aguja deja dicho hacia dónde apuntaba. */
const leaveHeading = (lens: HTMLElement | null) => () => {
  const needle = lens?.querySelector(".dial-needle");
  if (!needle) return;
  const { a, b } = new DOMMatrix(getComputedStyle(needle).transform);
  document.documentElement.style.setProperty("--heading", `${Math.atan2(b, a)}rad`);
};

export function Opening() {
  const t = useT();
  return (
    <section className="esc-pantalla" data-light="night">
      <header className="esc-cabecera">
        <SceneBar />
      </header>
      <div className="esc-cuerpo">
        <div className="esc-muestra">
          <div className="esc-lente" ref={leaveHeading}>
            <Dial needle="search" />
          </div>
        </div>
      </div>
      <p className="oculto-visual" role="status">
        {t("estado.cargando")}
      </p>
    </section>
  );
}
