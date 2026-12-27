"use client";
// El texto del QR vigente, para un escáner sin cámara (una laptop): se pega en "Escribir el código".
import { useQr } from "@/components/evento/QrRotante.tsx";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import { WINDOW_SECONDS } from "@/lib/qr-codec.ts";

const COPIED_MS = 2000;

export function CopyCode() {
  const t = useT();
  const { svg, texto } = useQr();
  return (
    <>
      <p>{t("evento.credencial.qrRota", { segundos: WINDOW_SECONDS })}</p>
      <BotonCopiar texto={texto} etiqueta={t("evento.credencial.copiarCodigo")} listo={t("evento.credencial.codigoCopiado")} duracionMs={COPIED_MS} chico={false} disabled={!svg} title={t("evento.credencial.copiarCodigoAria")} />
    </>
  );
}
