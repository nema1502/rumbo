"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RecoveryEmail } from "@/components/cuenta/RecoveryEmail.tsx";
import { emailAction, readPending, recoveryLink, replaceKey, startRecovery, submitKey, type Pending } from "@/components/login/keys.ts";
import { Aviso, Boton, Pantalla, Tarjeta } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { closePreviousPollar } from "@/lib/cerrar-sesion.ts";
import { ACCOUNT_PATH, LOGIN_PATH } from "@/lib/cuenta.ts";

export function Recovery({ pollarKey }: { pollarKey: string | null }) {
  const t = useT();
  const lang = useLang();
  const [link, setLink] = useState<ReturnType<typeof recoveryLink>>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [previousOpen, setPreviousOpen] = useState(false);
  const [done, setDone] = useState<"confirmed" | "cancelled" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);

  // El servidor vuelve a comprobar el plazo y la cancelación al iniciar y terminar el cambio.
  useEffect(() => {
    setReady(false);
    if (!pending) return;
    const timer = window.setTimeout(() => setReady(true), Math.max(0, pending.readyAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    // Abrir un enlace (incluso en un lector automático de correo) no cambia la cuenta.
    function read() {
      const incoming = recoveryLink(location.hash);
      setLink(incoming);
      setDone(null);
      setError(!!location.hash && !incoming);
      try {
        setPending(readPending(localStorage));
      } catch {
        // Aun sin almacenamiento se puede confirmar o cancelar con la llave anterior.
        setPending(null);
      }
      setLoaded(true);
    }
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setError(false);
    setPreviousOpen(false);
    setBusy(true);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function accept() {
    if (!link) return;
    if (link.action === "confirm") {
      await emailAction("confirm", link.token);
      setDone("confirmed");
    } else {
      setPending(await startRecovery(link.token, localStorage));
    }
    history.replaceState(history.state, "", location.pathname);
    setLink(null);
  }

  return (
    <Pantalla titulo={t(link?.action === "confirm" ? "llave.confirmar" : "llave.recuperar")}>
      {loaded && (
        <Tarjeta>
          {done ? (
            <p role="status">{t(done === "confirmed" ? "llave.confirmado" : "llave.cancelado")}</p>
          ) : link ? (
            <>
              <p>{t(link.action === "start" ? "llave.aviso" : "llave.confirmarAviso")}</p>
              <Boton disabled={busy} onClick={() => run(accept)}>{t(link.action === "start" ? "llave.iniciar" : "llave.confirmar")}</Boton>
            </>
          ) : (
            <>
              {pending && (
                <>
                  <p role="status">{t("llave.espera", { fecha: new Date(pending.readyAt).toLocaleString(lang) })}</p>
                  <Boton disabled={busy || !ready} onClick={() => run(async () => {
                    try {
                      await closePreviousPollar(pollarKey);
                    } catch {
                      setPreviousOpen(true);
                      return;
                    }
                    await replaceKey(pending, localStorage);
                    location.replace(ACCOUNT_PATH);
                  })}>{t("llave.cambiar")}</Boton>
                </>
              )}
              <Boton variante="secundario" disabled={busy} onClick={() => run(async () => {
                await submitKey({ action: "cancel" });
                setDone("cancelled");
              })}>{t("llave.cancelar")}</Boton>
              <RecoveryEmail action="request" />
            </>
          )}
          {previousOpen && <Aviso tono="alerta">{t("llave.errorCambio")}</Aviso>}
          {error && <Aviso tono="alerta">{t("llave.errorRecuperacion")}</Aviso>}
        </Tarjeta>
      )}
      <Link className="enlace" href={done === "confirmed" ? ACCOUNT_PATH : LOGIN_PATH}>{t(done === "confirmed" ? "nav.cuenta" : "nav.entrar")}</Link>
    </Pantalla>
  );
}
