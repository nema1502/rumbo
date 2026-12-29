"use client";
// La credencial guardada en el celular, mientras se la busca y cuando ya no está. Buscarla tarda menos que un parpadeo: se ve la
// noche sola, que es donde aparece la credencial. Si no está, sin señal no hay nada que hacer; con señal, está en la cuenta.
import { useSyncExternalStore } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { ACCOUNT_PATH } from "@/lib/cuenta.ts";
import { LostScene } from "./LostScene.tsx";

function onSignalChange(callback: () => void): () => void {
  addEventListener("online", callback);
  addEventListener("offline", callback);
  return () => {
    removeEventListener("online", callback);
    removeEventListener("offline", callback);
  };
}

export function NoCopy({ isLooking }: { isLooking: boolean }) {
  const t = useT();
  const hasSignal = useSyncExternalStore(onSignalChange, () => navigator.onLine, () => true);
  if (isLooking) {
    return (
      <Scene tone="night" look={RUMBO_LOOK} menu>
        <p className="oculto-visual" role="status">
          {t("evento.credencial.preparando")}
        </p>
      </Scene>
    );
  }
  return (
    <LostScene
      title={t("perdido.copia")}
      line={t(hasSignal ? "perdido.copiaConSenal" : "perdido.copiaSinSenal")}
      action={
        hasSignal ? (
          <BotonEnlace href={ACCOUNT_PATH} grande prefetch={false}>
            {t("perdido.cuenta")}
          </BotonEnlace>
        ) : (
          <Boton grande onClick={() => location.reload()}>
            {t("accion.reintentar")}
          </Boton>
        )
      }
    />
  );
}
