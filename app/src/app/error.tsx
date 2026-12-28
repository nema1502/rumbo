"use client";
// Cuando una página se rompe en el servidor o en el navegador: la misma escena que cuando algo no está, y un botón para probar otra vez.
import { useEffect } from "react";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset(): void }) {
  const t = useT();
  useEffect(() => console.error("[rumbo] La página se rompió", error), [error]);
  return (
    <LostScene
      title={t("error.titulo")}
      line={t("error.texto")}
      action={
        <Boton grande onClick={reset}>
          {t("accion.reintentar")}
        </Boton>
      }
    />
  );
}
