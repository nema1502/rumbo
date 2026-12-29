"use client";
// Cuando una página se rompe en el servidor o en el navegador: la misma escena que cuando algo no está, y un botón para probar otra vez.
import { useEffect } from "react";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

/**
 * Un archivo de la página que no llegó: se cortó la señal, o hay una versión nueva. El navegador ya lo dio por perdido y volver a dibujar
 * no lo pide otra vez, así que hay que recargar. Lo que se venía armando no se pierde: está guardado en la pestaña.
 */
const isFileMissing = ({ name, message }: Error): boolean => name === "ChunkLoadError" || /loading (?:css )?chunk|imported module/i.test(message);

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset(): void }) {
  const t = useT();
  useEffect(() => console.error("[rumbo] La página se rompió", error), [error]);
  return (
    <LostScene
      title={t("error.titulo")}
      line={t("error.texto")}
      action={
        <Boton grande onClick={() => (isFileMissing(error) ? location.reload() : reset())}>
          {t("accion.reintentar")}
        </Boton>
      }
    />
  );
}
