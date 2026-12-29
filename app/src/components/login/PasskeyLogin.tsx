"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { closePreviousPollar } from "@/lib/cerrar-sesion.ts";
import { ACCOUNT_PATH } from "@/lib/cuenta.ts";
import { submitKey } from "./keys.ts";
import { LoginIsland } from "./LoginIsland.tsx";
import "./login.css";

interface Props {
  title: ReactNode;
  reason?: string;
  back?: string | null;
  inside?: boolean;
  linking: boolean;
  pollarKey: string | null;
  previousPollar?: boolean;
  migrate?: () => void;
}

export function PasskeyLogin({ title, reason, back, inside, linking, pollarKey, previousPollar, migrate }: Props) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [another, setAnother] = useState(false);
  const signedIn = inside && !another && !linking;

  async function enter(action: "signup" | "login" | "link") {
    if (busy) return;
    setBusy(true);
    setError(null);
    // Vincular conserva la misma cuenta; entrar o dar de alta puede cambiarla.
    if (action !== "link") {
      try {
        await closePreviousPollar(pollarKey, previousPollar);
      } catch {
        setError(t("llave.errorCambio"));
        setBusy(false);
        return;
      }
    }
    try {
      await submitKey({ action });
      // Volver ya pasó por safeAppPath o safeReturnPath. En las invitaciones conservar el fragmento.
      if (back) window.location.replace(back);
      else window.location.reload();
    } catch {
      setError(t(linking ? "llave.errorVinculo" : "llave.error"));
      setBusy(false);
    }
  }

  return (
    <Scene className="login" tone="night" look={RUMBO_LOOK} isle={<LoginIsland isOpen={!!signedIn} isSearching={busy} />} menu>
      <div className="login-step llegan">
        <h1 className="login-title">{signedIn ? t("cuenta.entrar.adentro") : linking ? t("llave.titulo") : title}</h1>
        {reason && <p className="login-line">{reason}</p>}
        {!signedIn && <p className="login-line">{t(linking ? "llave.migrarAviso" : "llave.ayuda")}</p>}
        <div className="scene-action" aria-busy={busy}>
          {signedIn ? (
            <>
              <BotonEnlace grande href={ACCOUNT_PATH}>{t("nav.cuenta")}</BotonEnlace>
              <Boton grande variante="secundario" onClick={() => setAnother(true)}>{t("cuenta.entrar.conOtra")}</Boton>
            </>
          ) : linking ? (
            <Boton grande disabled={busy} onClick={() => enter("link")}>{t("llave.vincular")}</Boton>
          ) : (
            <>
              <Boton grande disabled={busy} onClick={() => enter("login")}>{t("llave.entrar")}</Boton>
              <Boton grande variante="secundario" disabled={busy} onClick={() => enter("signup")}>{t("llave.crear")}</Boton>
              {migrate && <button className="login-other" disabled={busy} onClick={migrate}>{t("llave.migrar")}</button>}
            </>
          )}
          {error && <p className="login-problem" role="alert">{error}</p>}
          {!signedIn && <Link className="enlace" href="/recuperar">{t("llave.recuperar")}</Link>}
        </div>
      </div>
    </Scene>
  );
}
