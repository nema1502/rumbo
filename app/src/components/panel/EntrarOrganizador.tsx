"use client";
// El ingreso a Rumbo: con Google o con el correo por Pollar (IngresoPollar.tsx) y después un toque más, que prueba que la cuenta es de quien entró (el desafío SEP-53 de
// /api/cuenta/desafio, firmado con client.stellar.sep53.signMessage) y abre la sesión en /api/organizador/entrar.
// Con la cookie puesta va a `volver` (ya revisada en el servidor) o se vuelve a pedir la misma página, que en /admin
// muestra Mis eventos. Lo usan /admin y las invitaciones, que hablan del panel, y /entrar, que es para todos (general).
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AccionesIngreso, FormulariosCorreo, useIngresoPollar } from "@/components/evento/IngresoPollar.tsx";
import { usePollar } from "@/components/evento/usePollar.ts";
import { ConfirmacionPollar } from "@/components/evento/ConfirmacionPollar.tsx";
import { cerrarSesion } from "@/lib/cerrar-sesion.ts";
import { FirmaPollarCancelada } from "@/lib/pollar-confirmacion.ts";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";

type Paso = "prueba" | "entrando";

interface Props {
  pollarKey: string;
  volver?: string | null;
  /** Lo que dice debajo del título, si no es lo de siempre (la invitación a un equipo). */
  bajada?: string;
  /** El ingreso de /entrar, para quien asiste y para quien organiza: los textos no hablan del panel. */
  general?: boolean;
  /** Algo para decir antes de los botones (que ya hay una sesión, por ejemplo). */
  aviso?: ReactNode;
}

const TEXTOS = {
  panel: { titulo: "panel.cuenta.titulo", accion: "panel.cuenta.entrar", entrando: "panel.cuenta.paso.entrando" },
  general: { titulo: "cuenta.entrar.titulo", accion: "cuenta.entrar.continuar", entrando: "cuenta.entrar.entrando" },
} as const;

export function EntrarOrganizador({ pollarKey, volver = null, bajada, general = false, aviso }: Props) {
  const textos = general ? TEXTOS.general : TEXTOS.panel;
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const pollar = usePollar(pollarKey);
  const ingreso = useIngresoPollar(pollar);
  const { client, wallet, profile } = pollar;
  const [paso, setPaso] = useState<Paso | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function entrar() {
    if (!client || !wallet || paso) return;
    setPaso("prueba");
    setError(null);
    const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    let entro = false;
    try {
      const desafio = await post("/api/cuenta/desafio", { publicKey: wallet.address, lang });
      if (desafio.status === 429) return setError(t("panel.cuenta.error.demasiados"));
      if (!desafio.ok) return setError(t("panel.cuenta.error.entrar"));
      const { challengeId, message } = (await desafio.json()) as { challengeId: string; message: string };
      const prueba = await pollar.confirmar({ tipo: general ? "ingreso" : "organizador", address: wallet.address }, () => client.stellar.sep53.signMessage(message));
      if (prueba.status !== "signed" || prueba.signerAddress !== wallet.address) {
        console.warn("[pollar] La cuenta no firmó el desafío", prueba.status === "error" ? (prueba.details ?? prueba.code) : "otra cuenta");
        return setError(t("panel.cuenta.error.prueba"));
      }
      setPaso("entrando");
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
      if (volver) router.replace(volver);
      else router.refresh();
    } catch (err) {
      console.warn("[pollar] No se pudo entrar como organizador", err);
      setError(t(err instanceof FirmaPollarCancelada ? "evento.cuenta.confirmacion.cancelada" : "panel.cuenta.error.entrar"));
    } finally {
      // Si salió bien, el paso se queda a la vista hasta que la página cambie; si no, el botón vuelve.
      if (!entro) setPaso(null);
    }
  }

  async function otraCuenta() {
    setError(null);
    ingreso.reiniciar();
    const salida = await cerrarSesion(pollarKey);
    if (salida !== "cerrada") setError(t(salida === "abierta" ? "cuenta.salir.error" : "cuenta.salir.pollarAbierta"));
  }

  const quien = profile?.email || "";
  return (
    <section className="pantalla form-inscripcion cuenta-organizador">
      <header className="pantalla-cabecera">
        <h1>{t(textos.titulo)}</h1>
        <p className="bajada">{bajada ?? (volver ? t("panel.cuenta.bajadaVolver") : t("panel.cuenta.bajada"))}</p>
      </header>
      <div className="pantalla-cuerpo">
        {aviso}
        {wallet ? (
          <Aviso tono="listo" className="cuenta-entro">
            <span>{quien ? t("panel.cuenta.entraste", { correo: quien }) : t("panel.cuenta.entrasteSinCorreo")}</span>
            <button type="button" className="enlace" onClick={otraCuenta} disabled={paso !== null}>
              {t("panel.cuenta.otraCuenta")}
            </button>
          </Aviso>
        ) : (
          <>
            <FormulariosCorreo ingreso={ingreso} pollar={pollar} />
            {/* Sin cuenta todavía, los botones van pegados al título: abajo, solos, dejaban un hueco en la pantalla. */}
            <div className="cuenta-acciones">
              <AccionesIngreso ingreso={ingreso} pollar={pollar} />
            </div>
          </>
        )}
      </div>
      <div className="pantalla-accion">
        {wallet ? pollar.confirmacion ? (
          <ConfirmacionPollar pedido={pollar.confirmacion} />
        ) : (
          <>
            <div aria-live="polite" className="cuenta-estado">
              {paso ? <Aviso>{t(paso === "prueba" ? "panel.cuenta.paso.prueba" : textos.entrando)}</Aviso> : error ? <Aviso tono="alerta">{error}</Aviso> : null}
            </div>
            <Boton grande onClick={entrar} disabled={paso !== null} aria-busy={paso !== null || undefined}>
              {t(textos.accion)}
            </Boton>
          </>
        ) : null}
        <p className="nota">{t("panel.cuenta.custodia")}</p>
      </div>
    </section>
  );
}
