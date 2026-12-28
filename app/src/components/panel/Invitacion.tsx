"use client";
// La invitación a coorganizar, en el navegador: lee la ficha del fragmento (/admin/invitacion#<ficha>), pregunta
// cómo está (POST /api/organizador/invitacion/estado) y, con la sesión de organizador, "Sumarme" la acepta (POST
// /api/organizador/invitacion). La ficha va siempre en el cuerpo, nunca en la dirección. Sin sesión, la puerta de entrar
// como organizador: al entrar, la página se vuelve a pedir (la ficha sigue en el fragmento) y se pregunta de nuevo. Quien ya
// está en el equipo, o es la dueña, va derecho a su panel. Qué toca en cada caso lo dice login/invite.ts.
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { inviteStep, type InviteAnswer } from "@/components/login/invite.ts";
import { LoginIsland } from "@/components/login/LoginIsland.tsx";
import "@/components/login/login.css";
import { LostScene } from "@/components/lost/LostScene.tsx";
import { EntrarOrganizador } from "@/components/panel/EntrarOrganizador.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

const ERRORES: Record<string, string> = {
  used: "panel.invitacion.usada",
  expired: "panel.invitacion.vencida",
  revoked: "panel.invitacion.anulada",
  missing: "panel.invitacion.noExiste",
  owner: "panel.invitacion.esTuyo",
  demasiados: "panel.cuenta.error.demasiados",
  general: "panel.equipo.error.general",
};

const post = (url: string, token: string) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }), cache: "no-store" });

export function Invitacion({ conSesion, nombre, pollarKey }: { conSesion: boolean; nombre: string; pollarKey: string | null }) {
  const t = useT();
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [vista, setVista] = useState<InviteAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** Ya es del equipo: la puerta se abre mientras llega el panel. */
  const [sumada, setSumada] = useState(false);

  useEffect(() => {
    let leida = "";
    try {
      leida = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      leida = "";
    }
    setToken(leida);
  }, []);

  // Se pregunta al abrir y otra vez después de entrar como organizador (conSesion cambia al volver a pedir la página).
  useEffect(() => {
    if (token === null) return;
    if (!token) {
      setVista({ signedIn: conSesion, state: "missing", eventName: null, ownerName: null, role: null, panelPath: null });
      return;
    }
    let vivo = true;
    setError(null);
    post("/api/organizador/invitacion/estado", token)
      .then(async (res) => {
        if (!vivo) return;
        if (res.status === 429) return setError("demasiados");
        if (!res.ok) return setError("general");
        setVista((await res.json()) as InviteAnswer);
      })
      .catch(() => {
        if (vivo) setError("general");
      });
    return () => {
      vivo = false;
    };
  }, [token, conSesion]);

  async function aceptar() {
    if (!token || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const res = await post("/api/organizador/invitacion", token);
      if (res.status === 401 && vista) return setVista({ ...vista, signedIn: false });
      const datos = (await res.json().catch(() => null)) as { ok?: boolean; path?: string; error?: string } | null;
      if (datos?.ok && typeof datos.path === "string") {
        setSumada(true);
        router.replace(datos.path);
        return;
      }
      setError(datos?.error ?? "general");
    } catch {
      setError("general");
    } finally {
      setEnviando(false);
    }
  }

  /** El nombre del evento es lo que se ve; de qué se trata va detrás del "?", que por eso le deja lugar. */
  const nombreDe = (evento: string) => (
    <BigName as="strong" width={274} height={170} most={76}>
      {evento}
    </BigName>
  );
  const problema = error && t(ERRORES[error] ?? ERRORES.general);
  const step = inviteStep(vista, { hasFailed: error !== null, pollarKey });
  if (step.kind === "looking") return <InviteScene title={t("panel.invitacion.cargando")} isSearching />;
  if (step.kind === "failed") {
    const deNuevo = (
      <Boton grande onClick={() => location.reload()}>
        {t("accion.reintentar")}
      </Boton>
    );
    return <LostScene title={t("error.titulo")} line={problema ?? ""} action={deNuevo} />;
  }
  if (step.kind === "gone") return <LostScene title={t("panel.invitacion.noSirve")} line={t(ERRORES[step.state] ?? ERRORES.missing)} action={<BotonEnlace href="/admin" grande>{t("panel.cuenta.misEventos")}</BotonEnlace>} />;
  if (step.kind === "noAccounts") {
    return <LostScene title={t("panel.invitacion.titulo")} line={t("panel.invitacion.sinCuentas")} action={<BotonEnlace href="/eventos" grande>{t("cuenta.sin.eventos")}</BotonEnlace>} />;
  }
  if (step.kind === "inside") {
    return (
      <InviteScene
        title={nombreDe(step.event)}
        line={t(step.isOwner ? "panel.invitacion.esTuyo" : "panel.invitacion.yaEstas")}
        isOpen
        action={
          <BotonEnlace href={step.path} grande>
            {t("panel.invitacion.irPanel")}
          </BotonEnlace>
        }
      />
    );
  }

  const quienInvita = step.from ? t("panel.invitacion.bajada", { quien: step.from }) : t("panel.invitacion.bajadaSinNombre");
  if (step.kind === "signIn") return <EntrarOrganizador pollarKey={step.pollarKey} titulo={nombreDe(step.event)} motivo={quienInvita} />;
  return (
    <InviteScene
      title={nombreDe(step.event)}
      line={quienInvita}
      isOpen={sumada}
      isSearching={enviando}
      guest={nombre}
      why={
        <Why title={t("panel.invitacion.titulo")}>
          <p>{t("panel.invitacion.queHace")}</p>
          <p>{t("panel.invitacion.nota")}</p>
          <p>{nombre ? t("panel.cuenta.quien", { nombre }) : t("panel.cuenta.quienSinNombre")}</p>
        </Why>
      }
      action={
        <>
          {problema && (
            <p className="login-problem" role="alert">
              {problema}
            </p>
          )}
          <Boton onClick={() => void aceptar()} disabled={enviando || sumada} aria-busy={enviando || sumada || undefined} grande>
            {t("panel.invitacion.sumarme")}
          </Boton>
        </>
      }
    />
  );
}

interface InviteSceneProps {
  title: ReactNode;
  line?: string;
  why?: ReactNode;
  action?: ReactNode;
  isOpen?: boolean;
  isSearching?: boolean;
  guest?: string;
}

/** La isla del ingreso, con el nombre del evento al que te invitan. */
function InviteScene({ title, line, why, action, isOpen = false, isSearching = false, guest }: InviteSceneProps) {
  return (
    <Scene className="login" tone="night" look={RUMBO_LOOK} isle={<LoginIsland isOpen={isOpen} isSearching={isSearching && !isOpen} guest={guest} />} action={action} menu>
      <div className="login-step" role={isSearching && !action ? "status" : undefined}>
        <div className="login-head">
          <h1 className="login-title">{title}</h1>
          {why}
        </div>
        {line && <p className="login-line">{line}</p>}
      </div>
    </Scene>
  );
}
