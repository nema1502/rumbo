"use client";
// Anotarse cuando la credencial está a nombre de la cuenta propia (Google o el correo): Rumbo no puede firmar por
// ella, así que la persona entra con esa cuenta y le da permiso. Es solo para la lista: el voto sale sin la cuenta.
import { useState } from "react";
import { Aviso, Boton } from "@/components/ui.tsx";
import { AccionesIngreso, FormulariosCorreo, useIngresoPollar } from "@/components/evento/IngresoPollar.tsx";
import { usePollar } from "@/components/evento/usePollar.ts";
import { useT } from "@/i18n/client.tsx";
import { FirmaPollarCancelada } from "@/lib/pollar-confirmacion.ts";
import type { EnrollResult } from "@/lib/voto/pedidos.ts";

interface Props {
  pollarKey: string;
  anotando: boolean;
  anotarme: (account: string, signedAuthEntry?: string) => Promise<EnrollResult | null>;
}

export function AnotarConCuenta({ pollarKey, anotando, anotarme }: Props) {
  const t = useT();
  const pollar = usePollar(pollarKey);
  const ingreso = useIngresoPollar(pollar);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { client, wallet, confirmacion } = pollar;

  /** Pide lo que hay que autorizar (vence en minutos; `enroll` ya comprobó qué dice), la cuenta lo firma y se repite con eso. */
  async function seguir() {
    if (!client || !wallet) return;
    setOcupado(true);
    setError(null);
    try {
      const pedido = await anotarme(wallet.address);
      if (!pedido || pedido.ok || pedido.problem !== "sign_required" || !pedido.sign) return;
      const { authEntry, validUntilLedger } = pedido.sign;
      const firmada = await pollar.confirmar({ tipo: "autorizacion", address: wallet.address }, () => client.signAuthEntry(authEntry, { validUntilLedger }));
      if (firmada.status !== "signed") return setError(t("voto.cuenta.error"));
      await anotarme(wallet.address, firmada.signedAuthEntry);
    } catch (e) {
      setError(t(e instanceof FirmaPollarCancelada ? "evento.cuenta.confirmacion.cancelada" : "voto.cuenta.error"));
    } finally {
      setOcupado(false);
    }
  }

  if (confirmacion) {
    return (
      <div className="vote-account-steps" role="group" aria-label={t("evento.cuenta.confirmacion.titulo")}>
        <p>{t("voto.cuenta.permiso")}</p>
        <Boton grande onClick={confirmacion.confirmar} autoFocus>
          {t("evento.cuenta.confirmacion.aceptar")}
        </Boton>
        <Boton variante="secundario" onClick={confirmacion.cancelar}>
          {t("evento.cuenta.confirmacion.cancelar")}
        </Boton>
      </div>
    );
  }

  return (
    <div className="vote-account-steps">
      {wallet ? (
        <>
          <Boton grande onClick={() => void seguir()} disabled={ocupado || anotando}>
            {ocupado || anotando ? t("voto.tarjeta.avance.enrolling") : t("voto.cuenta.seguir")}
          </Boton>
          <button type="button" className="enlace" disabled={ocupado} onClick={() => (ingreso.reiniciar(), void client?.logout().catch(() => undefined))}>
            {t("evento.cuenta.salir")}
          </button>
        </>
      ) : (
        <>
          <p>{t("voto.cuenta.intro")}</p>
          <FormulariosCorreo ingreso={ingreso} pollar={pollar} />
          <AccionesIngreso ingreso={ingreso} pollar={pollar} />
        </>
      )}
      {error && <Aviso tono="alerta">{error}</Aviso>}
    </div>
  );
}
