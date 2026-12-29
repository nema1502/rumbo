"use client";
// El ingreso a Rumbo: con Google o con el correo por Pollar (IngresoPollar.tsx) y después un toque más, que prueba que la cuenta es
// de quien entró (el desafío SEP-53 de /api/cuenta/desafio, firmado con client.stellar.sep53.signMessage) y abre la sesión en
// /api/organizador/entrar. Con la cookie puesta va a `volver` (ya revisada en el servidor) o se vuelve a pedir la misma página,
// que en /admin muestra Mis eventos. Lo usan /admin y las invitaciones, que hablan del panel, y /entrar, que es para todos
// (general). Acá está lo que pasa; lo que se ve, un paso a la vez, está en components/login.
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useIngresoPollar } from "@/components/evento/IngresoPollar.tsx";
import { usePollar } from "@/components/evento/usePollar.ts";
import { PasskeyLogin } from "@/components/login/PasskeyLogin.tsx";
import { LoginScene } from "@/components/login/LoginScene.tsx";
import { loginStep } from "@/components/login/step.ts";
import { useLang, useT } from "@/i18n/client.tsx";
import { cerrarSesion } from "@/lib/cerrar-sesion.ts";
import { FirmaPollarCancelada } from "@/lib/pollar-confirmacion.ts";

/** Se pide el permiso, se prueba la cuenta, y Rumbo ya abrió la sesión. */
type Paso = "permiso" | "prueba" | "adentro";

interface Props {
  pollarKey: string | null;
  passkeys?: boolean;
  previousPollar?: boolean;
  volver?: string | null;
  /** A qué se entra y por qué, si alguien lo mandó acá: el evento de una invitación, y quién invita. */
  titulo?: ReactNode;
  motivo?: string;
  /** El ingreso de /entrar, para quien asiste y para quien organiza: el título no habla del panel. */
  general?: boolean;
  /** Ya hay una sesión en este navegador. */
  adentro?: boolean;
}

export function EntrarOrganizador(props: Props) {
  const t = useT();
  const [legacy, setLegacy] = useState(false);
  const [linking, setLinking] = useState(false);
  const { pollarKey, passkeys } = props;
  // usePollar carga el SDK al montarse. Con llaves, montarlo sólo a pedido.
  if (passkeys && (!legacy || linking)) {
    return (
      <PasskeyLogin
        title={props.titulo ?? t(props.general ? "cuenta.entrar.titulo" : "cuenta.entrar.panel")}
        reason={props.motivo}
        back={props.volver}
        inside={props.adentro}
        pollarKey={pollarKey}
        previousPollar={props.previousPollar}
        linking={linking}
        migrate={pollarKey ? () => setLegacy(true) : undefined}
      />
    );
  }
  return pollarKey && <LegacyLogin {...props} pollarKey={pollarKey} adentro={!passkeys && props.adentro} onVerified={passkeys ? () => setLinking(true) : undefined} />;
}

function LegacyLogin({ pollarKey, volver = null, titulo, motivo, general = false, adentro = false, onVerified }: Props & { pollarKey: string; onVerified?: () => void }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const pollar = usePollar(pollarKey);
  const ingreso = useIngresoPollar(pollar);
  const { client, wallet, profile, confirmacion } = pollar;
  const [paso, setPaso] = useState<Paso | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conOtra, setConOtra] = useState(false);

  async function entrar() {
    if (!client || !wallet || paso) return;
    setPaso("permiso");
    setError(null);
    const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    let entro = false;
    try {
      const desafio = await post("/api/cuenta/desafio", { publicKey: wallet.address, lang });
      if (desafio.status === 429) return setError(t("panel.cuenta.error.demasiados"));
      if (!desafio.ok) return setError(t("panel.cuenta.error.entrar"));
      const { challengeId, message } = (await desafio.json()) as { challengeId: string; message: string };
      const prueba = await pollar.confirmar({ tipo: general ? "ingreso" : "organizador", address: wallet.address }, () => {
        setPaso("prueba");
        return client.stellar.sep53.signMessage(message);
      });
      if (prueba.status !== "signed" || prueba.signerAddress !== wallet.address) {
        console.warn("[pollar] La cuenta no firmó el desafío", prueba.status === "error" ? (prueba.details ?? prueba.code) : "otra cuenta");
        return setError(t("panel.cuenta.error.prueba"));
      }
      const sesion = await post("/api/organizador/entrar", {
        wallet: { provider: "pollar", publicKey: wallet.address, challengeId, signature: prueba.signature },
        name: profile?.name ?? "",
        lang,
      });
      if (sesion.status === 429) return setError(t("panel.cuenta.error.demasiados"));
      if (sesion.status === 503) return setError(t("panel.cuenta.sinPollar"));
      if (!sesion.ok) return setError(t("panel.cuenta.error.entrar"));
      // La cookie ya está: de vuelta al panel del que venía, o la página se vuelve a pedir y muestra Mis eventos.
      entro = true;
      setPaso("adentro");
      if (onVerified) onVerified();
      else if (volver) router.replace(volver);
      else router.refresh();
    } catch (err) {
      console.warn("[pollar] No se pudo entrar como organizador", err);
      setError(t(err instanceof FirmaPollarCancelada ? "evento.cuenta.confirmacion.cancelada" : "panel.cuenta.error.entrar"));
    } finally {
      // Si salió bien, la puerta queda abierta hasta que la página cambie; si no, el botón vuelve.
      if (!entro) setPaso(null);
    }
  }

  async function otraCuenta() {
    setError(null);
    ingreso.reiniciar();
    const salida = await cerrarSesion(pollarKey);
    if (salida !== "cerrada") setError(t(salida === "abierta" ? "cuenta.salir.error" : "cuenta.salir.pollarAbierta"));
  }

  const sigueAdentro = adentro && !conOtra;
  /** Lo que falló antes de tener la cuenta. El código equivocado se dice en su campo. */
  const alEntrar = pollar.loadFailed ? "evento.cuenta.error.cargar" : ingreso.errorCode && !ingreso.codigoMal ? "evento.cuenta.error.entrar" : null;
  return (
    <LoginScene
      step={loginStep({
        isInside: sigueAdentro,
        auth: pollar.auth.step,
        hasAccount: wallet !== null,
        wantsEmail: ingreso.conElCorreo,
        asksCode: ingreso.pidiendoCodigo,
        asksConsent: confirmacion !== null,
        isOpening: paso === "prueba" || paso === "adentro",
      })}
      ingreso={ingreso}
      title={titulo ?? t(general ? "cuenta.entrar.titulo" : "cuenta.entrar.panel")}
      reason={motivo}
      name={profile?.name ?? ""}
      email={profile?.email ?? ""}
      isBusy={paso !== null || ingreso.enCurso}
      isOpen={paso === "adentro"}
      error={error ?? (alEntrar && t(alEntrar))}
      onEnter={() => void entrar()}
      onAnotherAccount={() => (sigueAdentro ? setConOtra(true) : void otraCuenta())}
      consent={confirmacion && { accept: confirmacion.confirmar, refuse: confirmacion.cancelar }}
    />
  );
}
