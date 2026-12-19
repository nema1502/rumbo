"use client";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { guardar, type Copia } from "@/lib/credencial-local.ts";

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
  const [id, setId] = useState<string | null>();
  useEffect(() => {
    let vivo = true;
    async function iniciar() {
      try {
        await preparar();
        if (!vivo) return;
        const local = await guardar(localStorage, copia, clave);
        if (vivo) setId(local);
      } catch {
        if (vivo) setId(null);
      }
    }
    void iniciar();
    return () => { vivo = false; };
  }, [copia, clave]);

  return (
    <aside className="tarjeta credencial-guardar chico">
      {id && <link rel="manifest" href={`/p/inicio/${id}/manifest.webmanifest`} />}
      <strong role="status">
        {t(id ? "evento.credencial.guardada" : id === null ? "evento.credencial.noGuardada" : "evento.credencial.guardando")}
      </strong>
      {id && <p>{t("evento.credencial.inicio")}</p>}
      {id !== null && <p>{t("evento.credencial.interno")}</p>}
    </aside>
  );
}
