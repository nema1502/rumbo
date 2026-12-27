"use client";
import { useEffect, useState } from "react";
import { NoCopy } from "@/components/lost/NoCopy.tsx";
import { OfflineMark } from "@/components/lost/OfflineMark.tsx";
import { I18nProvider } from "@/i18n/client.tsx";
import { dictionaries, makeT } from "@/i18n/index.ts";
import { abrir, type Copia } from "@/lib/credencial-local.ts";
import { Credencial } from "./Credencial.tsx";
import { QrRotante } from "./QrRotante.tsx";

export function CredencialGuardada() {
  const [copia, setCopia] = useState<Copia | null>();
  useEffect(() => {
    let vivo = true;
    async function leer() {
      setCopia(undefined);
      const url = location.href;
      try {
        const datos = await abrir(localStorage, new URL(url));
        if (vivo && url === location.href) setCopia(datos);
      } catch {
        if (vivo) setCopia(null);
      }
    }
    void leer();
    window.addEventListener("hashchange", leer);
    return () => {
      vivo = false;
      window.removeEventListener("hashchange", leer);
    };
  }, []);
  if (!copia) return <NoCopy isLooking={copia === undefined} />;
  const traducir = makeT(copia.lang);
  return (
    <I18nProvider lang={copia.lang} messages={dictionaries[copia.lang]}>
      <section className="pantalla credencial-pantalla credencial-local" lang={copia.lang}>
        <div className="pantalla-cuerpo">
          <Credencial view={copia.view} evento={copia.evento} detalle={copia.detalle} t={traducir} qr={<QrRotante grant={copia.live} />} />
          <OfflineMark t={traducir} />
        </div>
      </section>
    </I18nProvider>
  );
}
