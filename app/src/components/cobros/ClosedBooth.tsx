"use client";
// Un código que no abre ninguna caja: está mal escrito, quien organiza lo cambió, o el stand ya no está. Queda su lugar, punteado.
import { Scene } from "@/components/scene/Scene.tsx";
import { Ground } from "@/components/sponsor/Ground.tsx";
import { useT } from "@/i18n/client.tsx";
import { defaultLook } from "@/world/templates.ts";
import { EmptyLot } from "./booth/EmptyLot.tsx";
import "./pegatinas.css";
import "./pagar.css";

/** `isBlocked`: hubo muchos códigos equivocados desde esa conexión, y hay que esperar. */
export function ClosedBooth({ isBlocked = false }: { isBlocked?: boolean }) {
  const t = useT();
  return (
    <Scene
      className="pay closed-booth"
      tone="night"
      look={defaultLook(null)}
      menu
      action={
        // Un enlace común: el permiso de la cámara del escáner llega con la página, y el enlace de Next no la cambia.
        <a className="boton boton-primario" href="/scan">
          {t("cobros.cerrada.boton")}
        </a>
      }
    >
      <div className="fair">
        <Ground />
        <div className="fair-booth">
          <EmptyLot />
        </div>
        <div className="fair-who">
          <h1 className="fair-title">{t("cobros.cerrada.titulo")}</h1>
          <p className="fair-line">{t(isBlocked ? "stands.panel.demasiados" : "cobros.cerrada.texto")}</p>
        </div>
      </div>
    </Scene>
  );
}
