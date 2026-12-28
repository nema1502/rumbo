"use client";
// Un código en la pared, para abrir algo con la cámara del celular. Con qué dibujarlo se baja recién cuando hay uno.
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import type { QrDrawing } from "@/lib/qr-svg.ts";

export function WallQr({ href, label }: { href: string; label: string }) {
  const t = useT();
  const [qr, setQr] = useState<QrDrawing | null>(null);
  useEffect(() => {
    let left = false;
    const url = new URL(href, location.href).href;
    import("@/lib/qr-svg.ts")
      .then(({ drawQr }) => {
        if (!left) setQr(drawQr(url, "Byte"));
      })
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [href]);
  return (
    <a className="live-qr" href={href} target="_blank" rel="noopener" aria-label={t("mundo.vivo.qr", { que: label })} data-panel>
      <svg viewBox={qr ? `0 0 ${qr.size} ${qr.size}` : "0 0 1 1"} aria-hidden="true" shapeRendering="crispEdges">
        {qr && <path d={qr.path} />}
      </svg>
      <span>{label}</span>
    </a>
  );
}
