"use client";
// Subir el logo propio. Se achica en el navegador: el archivo original no sale del aparato.
import { useRef, useState, type ChangeEvent } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { readLogo, type LogoProblem, type ReadyLogo } from "../logo-file.ts";

const PROBLEMS: Record<LogoProblem, string> = { tooBig: "mundo.armar.look.muyGrande", notAnImage: "mundo.armar.look.noSirve" };

interface LogoUploadProps {
  /** Si ya hay uno: entonces es para cambiarlo, y alcanza con el dibujo. */
  isChange: boolean;
  onLogo(logo: ReadyLogo): void;
}

export function LogoUpload({ isChange, onLogo }: LogoUploadProps) {
  const t = useT();
  const [status, setStatus] = useState<"idle" | "working" | LogoProblem>("idle");
  const turn = useRef<AbortController>(null);
  const label = t(isChange ? "mundo.armar.look.otro" : "mundo.armar.look.subir");
  const upload = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];
    // Elegir otra vez el mismo archivo tiene que volver a probar.
    target.value = "";
    if (!file) return;
    // Si se elige otro mientras tanto vale el último: el anterior deja de trabajar, y no llega después a pisarlo.
    turn.current?.abort();
    const { signal } = (turn.current = new AbortController());
    setStatus("working");
    const answer = await readLogo(file, signal);
    if (signal.aborted) return;
    const isProblem = typeof answer === "string";
    setStatus(isProblem ? answer : "idle");
    if (!isProblem) onLogo(answer);
  };
  return (
    <>
      <label className="build-upload" title={label} data-change={isChange || undefined}>
        <input type="file" aria-label={label} accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={upload} />
        <Icon name={isChange ? "replay" : "picture"} />
        {!isChange && <span>{t(status === "working" ? "mundo.armar.unMomento" : "mundo.armar.look.subir")}</span>}
      </label>
      <p className="build-upload-problem" role="status">
        {status !== "idle" && status !== "working" && t(PROBLEMS[status])}
      </p>
    </>
  );
}
