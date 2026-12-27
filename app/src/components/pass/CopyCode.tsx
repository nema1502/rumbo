"use client";
// El texto del QR vigente, para un escáner sin cámara (una laptop): se pega en "Escribir el código".
import { useQr } from "@/components/evento/QrRotante.tsx";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { QrIcon } from "./QrIcon.tsx";
import { ToolFace } from "./ToolFace.tsx";

const COPIED_MS = 2000;

export function CopyCode() {
  const t = useT();
  const { svg, texto } = useQr();
  return (
    <BotonCopiar
      className="tool"
      texto={texto}
      etiqueta={<ToolFace icon={<QrIcon />}>{t("evento.credencial.copiarCodigo")}</ToolFace>}
      listo={<ToolFace icon={<Icon name="check" />}>{t("evento.credencial.codigoCopiado")}</ToolFace>}
      duracionMs={COPIED_MS}
      chico={false}
      disabled={!svg}
      title={t("evento.credencial.copiarCodigoAria")}
    />
  );
}
