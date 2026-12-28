"use client";
// Mostrar la insignia: su imagen y su página, con el menú del celular. Donde no se puede mandar una imagen va el enlace solo y, donde no
// hay menú, se copia.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

const COPIED_MS = 2200;

export function ShowIt({ path, title }: { path: string; title: string }) {
  const t = useT();
  const picture = useRef<File | null>(null);
  const [isCopied, setCopied] = useState(false);
  // Se la pide al abrir: el menú tiene que salir con el toque, y si hay que esperar la imagen el celular ya no lo deja.
  useEffect(() => {
    const gone = new AbortController();
    void fetch(`/api${path}/imagen`, { signal: gone.signal })
      .then(async (answer) => {
        if (answer.ok) picture.current = new File([await answer.blob()], "rumbo.png", { type: "image/png" });
      })
      .catch(() => undefined);
    return () => gone.abort();
  }, [path]);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const send = async () => {
    const link = { title, url: new URL(path, location.origin).href };
    const whole = picture.current && { ...link, files: [picture.current] };
    // Si cierra el menú sin mandar nada no es un error.
    if (typeof navigator.share === "function") return void navigator.share(whole && navigator.canShare?.(whole) ? whole : link).catch(() => undefined);
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      // El navegador no deja copiar: su página se abre, y se la copia de ahí
      window.open(link.url, "_blank", "noopener");
    }
  };
  return (
    <button type="button" className="boton boton-primario" aria-live="polite" onClick={() => void send()}>
      {isCopied && <Icon name="check" />}
      {t(isCopied ? "insignia.ventana.copiada" : "insignia.ventana.mostrar")}
    </button>
  );
}
