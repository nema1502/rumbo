// Stellar no contestó. No se inventa ningún número: la aguja busca, porque la página vuelve a preguntar sola, y quien no quiere
// esperar toca. El auspicio sigue como estaba.
import { Dial } from "@/components/scene/Dial.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { defaultLook } from "@/world/templates.ts";
import "./pool.css";

export function PoolOffline({ t, path }: { t: T; path: string }) {
  const tryAgain = (
    <BotonEnlace href={path} prefetch={false}>
      {t("accion.reintentar")}
    </BotonEnlace>
  );
  return (
    <Scene tone="night" look={defaultLook(null)} className="pool-offline" menu action={tryAgain}>
      <Dial lights={[]} needle="search" />
      <h1>{t("pozo.sinConexion.titulo")}</h1>
      <p>{t("pozo.sinConexion.texto")}</p>
    </Scene>
  );
}
