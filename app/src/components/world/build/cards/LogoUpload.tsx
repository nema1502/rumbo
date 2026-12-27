"use client";
// Subir el logo propio. Se achica en el navegador: el archivo original no sale del aparato.
import { useState, type ChangeEvent } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { readLogo, type ReadyLogo } from "../logo-file.ts";

interface LogoUploadProps {
  /** Si ya hay uno: entonces es para cambiarlo, y alcanza con el dibujo. */
  isChange: boolean;
  onLogo(logo: ReadyLogo): void;
}

export function LogoUpload({ isChange, onLogo }: LogoUploadProps) {
  const t = useT();
  const [status, setStatus] = useState<"idle" | "working" | "failed">("idle");
  const label = t(isChange ? "mundo.armar.look.otro" : "mundo.armar.look.subir");
  const upload = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];
    // Elegir otra vez el mismo archivo tiene que volver a probar.
    target.value = "";
    if (!file) return;
    setStatus("working");
    const logo = await readLogo(file);
    setStatus(logo ? "idle" : "failed");
    if (logo) onLogo(logo);
  };
  return (
    <>
      <label className="build-upload" title={label} data-change={isChange || undefined}>
        <input type="file" aria-label={label} accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={upload} />
        <Icon name={isChange ? "replay" : "picture"} />
        {!isChange && <span>{t(status === "working" ? "mundo.armar.unMomento" : "mundo.armar.look.subir")}</span>}
      </label>
      <p className="build-upload-problem" role="status">
        {status === "failed" && t("mundo.armar.look.noSirve")}
      </p>
    </>
  );
}
