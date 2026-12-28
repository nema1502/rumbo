"use client";
// Guarda la credencial en este celular, para que abra sin señal, y dice cómo dejarla a mano. Se guarda sola, se abra o no la
// explicación, y otra vez cada vez que cambia algo.
import { useEffect, useRef, useState } from "react";
import { useCardNews } from "@/components/world/path/card-news.ts";
import { Pop } from "@/components/scene/Pop.tsx";
import { ToolFace } from "@/components/pass/ToolFace.tsx";
import { useT } from "@/i18n/client.tsx";
import { copiaActual, guardar, type Copia } from "@/lib/credencial-local.ts";
import { Icon } from "@/world/icons.tsx";
import { useEstadoCredencial } from "./CredencialAlDia.tsx";

async function preparar() {
  const registro = await navigator.serviceWorker.register("/credencial-sw.js", { scope: "/p/" });
  if (registro.active?.state === "activated") return;
  const worker = registro.installing ?? registro.waiting ?? registro.active;
  if (!worker) throw new Error("sw");
  await new Promise<void>((resolve, reject) => {
    const verificar = () => {
      if (worker.state === "activated") resolve();
      else if (worker.state === "redundant") reject(new Error("sw"));
      else return;
      worker.removeEventListener("statechange", verificar);
    };
    worker.addEventListener("statechange", verificar);
    verificar();
  });
}

export function CredencialGuardar({ copia, clave }: { copia: Copia; clave: string }) {
  const t = useT();
  const estado = useEstadoCredencial();
  const noticias = useCardNews();
  const preparado = useRef<Promise<void> | null>(null);
  const [id, setId] = useState<string | null>();
  useEffect(() => {
    let vivo = true;
    async function iniciar() {
      try {
        preparado.current ??= preparar();
        await preparado.current;
        if (!vivo) return;
        // Dos pestañas abiertas deben reutilizar el mismo acceso de inicio, incluso en el primer guardado.
        const escribir = () => guardar(localStorage, copiaActual(copia, estado, noticias), clave, undefined, () => vivo);
        const local = await (navigator.locks ? navigator.locks.request("rumbo.credencial.guardar", escribir) : escribir());
        if (vivo) setId(local);
      } catch {
        if (vivo) setId(null);
      }
    }
    void iniciar();
    return () => { vivo = false; };
  }, [copia, clave, estado, noticias]);

  return (
    <Pop className="why tool" label={t("pase.hoja.guardar")} icon={<ToolFace icon={<Icon name="noSignal" />}>{t("pase.hoja.senal")}</ToolFace>}>
      {id && <link rel="manifest" href={`/p/inicio/${id}/manifest.webmanifest`} />}
      <strong className="why-title">{t("pase.hoja.guardar")}</strong>
      <div className="why-text">
        <p role="status">{t(id ? "evento.credencial.guardada" : id === null ? "evento.credencial.noGuardada" : "evento.credencial.guardando")}</p>
        {id && <p>{t("evento.credencial.inicio")}</p>}
        {id !== null && <p>{t("evento.credencial.interno")}</p>}
      </div>
    </Pop>
  );
}
