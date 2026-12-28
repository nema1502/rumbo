// Stellar no contestó: la página de la insignia no dice nada que no haya podido leer. La aguja busca, porque la página vuelve a preguntar
// sola, y quien no quiere esperar toca. Son las mismas palabras que en la página de un auspicio (components/sponsor/PoolOffline.tsx).
import { Dial } from "@/components/scene/Dial.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { defaultLook } from "@/world/templates.ts";
import "@/components/sponsor/pool.css";

export function BadgeOffline({ t, path }: { t: T; path: string }) {
  const tryAgain = (
    <BotonEnlace href={path} prefetch={false}>
      {t("accion.reintentar")}
    </BotonEnlace>
  );
  return (
    <Scene tone="night" look={defaultLook(null)} className="pool-offline" menu action={tryAgain}>
      <Dial lights={[]} needle="search" />
      <h1>{t("pozo.sinConexion.titulo")}</h1>
    </Scene>
  );
}
