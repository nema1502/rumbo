"use client";
// La credencial guardada en este celular, para abrirla sin señal: la misma escena, como quedó la última vez, y su QR, que se renueva
// sin red. Lo que cambió después no lo puede saber, y lo dice (OfflineMark.tsx).
import { useEffect, useState } from "react";
import { NoCopy } from "@/components/lost/NoCopy.tsx";
import { OfflineMark } from "@/components/lost/OfflineMark.tsx";
import { GlowPerson } from "@/components/pass/glow/GlowPerson.tsx";
import { MyThings } from "@/components/pass/MyThings.tsx";
import { PassSheet } from "@/components/pass/PassSheet.tsx";
import { PassStub } from "@/components/pass/PassStub.tsx";
import { startFinish } from "@/components/pass/wardrobe/saving.ts";
import { PassPath } from "@/components/world/path/PassPath.tsx";
import { I18nProvider, useT } from "@/i18n/client.tsx";
import { dictionaries } from "@/i18n/index.ts";
import { abrir, type Copia } from "@/lib/credencial-local.ts";
import { defaultLook } from "@/world/templates.ts";
import { Credencial } from "./Credencial.tsx";

/** La copia no guarda la zona horaria: la escena solo la usa para compartir, y eso se hace con conexión. */
const NO_ZONE = "UTC";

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
  return (
    <I18nProvider lang={copia.lang} messages={dictionaries[copia.lang]}>
      <div className="credencial-local" lang={copia.lang}>
        <Abierta copia={copia} />
      </div>
    </I18nProvider>
  );
}

function Abierta({ copia: { view, live, evento, detalle } }: { copia: Copia }) {
  const t = useT();
  const look = view.path?.look ?? defaultLook(null);
  return (
    <>
      <Credencial view={view} figure={<GlowPerson seed={view.person.name} code={view.person.character} finish={startFinish(view.person.character)} />} evento={{ id: "", name: evento, timezone: NO_ZONE }} live={live}>
        <PassSheet look={look}>
          {view.path && <PassPath {...view.path} />}
          <MyThings look={look} />
          <PassStub when={detalle} ticket={view.ticketType.name} number={view.number} total={view.total} />
        </PassSheet>
      </Credencial>
      <OfflineMark t={t} />
    </>
  );
}
