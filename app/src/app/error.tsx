"use client";
// Cuando una página se rompe en el servidor o en el navegador: la misma escena que cuando algo no está, y un botón para probar otra vez.
import { useEffect, useState } from "react";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { timeLimit } from "@/lib/time-limit.ts";

/**
 * Un archivo de la página que no llegó: se cortó la señal, o hay una versión nueva. El navegador ya lo dio por perdido y volver a dibujar
 * no lo pide otra vez, así que hay que recargar. Lo que se venía armando no se pierde: está guardado en la pestaña.
 */
const isFileMissing = ({ name, message }: Error): boolean => name === "ChunkLoadError" || /loading (?:css )?chunk|imported module/i.test(message);

/** Lo que se espera a que conteste el servidor. Dormido, tarda hasta cuatro segundos. */
const ANSWER_MS = 6000;

/**
 * Si al recargar va a haber página. Sin señal no la hay, y se perdería la credencial que estaba abierta. No alcanza con que el navegador
 * diga que hay red: el wifi de un evento puede estar conectado y no tener salida.
 */
async function canReload(): Promise<boolean> {
  try {
    const { ok } = await fetch(location.href, { method: "HEAD", cache: "no-store", signal: timeLimit(ANSWER_MS) });
    return ok;
  } catch {
    return false;
  }
}

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset(): void }) {
  const t = useT();
  useEffect(() => console.error("[rumbo] La página se rompió", error), [error]);
  const [isAsking, setAsking] = useState(false);
  const tryAgain = async () => {
    if (isFileMissing(error)) {
      setAsking(true);
      if (await canReload()) return location.reload();
      setAsking(false);
    }
    // Vuelve a lo que se estaba viendo, que sigue acá aunque no haya señal
    reset();
  };
  return (
    <LostScene
      title={t("error.titulo")}
      line={t("error.texto")}
      action={
        <Boton grande disabled={isAsking} aria-busy={isAsking || undefined} onClick={() => void tryAgain()}>
          {t("accion.reintentar")}
        </Boton>
      }
    />
  );
}
