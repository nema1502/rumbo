"use client";
// Darle un premio a alguien desde su fila del panel: se toca cuál, y sale un QR de un solo uso para que lo lea con su celular. Cerrarlo no
// pierde nada: se toca otra vez, y el de antes deja de servir. Cuando la persona lo confirma, el panel se lo suma y el QR se va solo.
import { useState } from "react";
import { Boton } from "@/components/ui.tsx";
import { useLang } from "@/i18n/client.tsx";
import { fill } from "@/i18n/format.ts";
import { vales } from "@/i18n/vales.ts";
import { postJson } from "@/lib/http.ts";
import { drawQr } from "@/lib/qr-svg.ts";

const TIMEOUT_MS = 15_000;

interface Prize {
  id: string;
  name: string;
}

interface DarValeProps {
  slug: string;
  pass: { id: string; name: string };
  /** Lo que se le puede dar a esa persona ahora. Con otra cosa no se muestra. */
  gifts: readonly Prize[];
  onVencida: () => void;
}

export function DarVale({ slug, pass, gifts, onVencida }: DarValeProps) {
  const t = vales[useLang()];
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [voucher, setVoucher] = useState<{ prize: Prize; url: string } | null>(null);

  async function give(prize: Prize) {
    if (asking) return;
    setAsking(true);
    setProblem(null);
    try {
      const { status, data } = await postJson<{ token?: string }>(`/api/admin/${encodeURIComponent(slug)}/vales`, { passId: pass.id, benefitId: prize.id }, TIMEOUT_MS);
      if (status === 401) onVencida();
      // La dirección del evento va a la vista, para recibirlo en su isla. La ficha, después del #: no llega al servidor hasta que se lo confirma.
      if (data?.token) setVoucher({ prize, url: `${location.origin}/vale?e=${encodeURIComponent(slug)}#${data.token}` });
      else setProblem(status === 409 ? t.gone : t.failed);
    } catch {
      setProblem(t.failed);
    } finally {
      setAsking(false);
    }
  }

  // Al confirmarlo, ese premio ya no está entre lo que se le puede dar.
  if (voucher && gifts.some(({ id }) => id === voucher.prize.id)) {
    const { size, path } = drawQr(voucher.url, "Byte");
    return (
      <div className="pase-vale">
        <strong>{voucher.prize.name}</strong>
        <svg className="pase-vale-qr" role="img" aria-label={fill(t.giveTo, { premio: voucher.prize.name, nombre: pass.name })} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
          <path fill="#000" d={path} />
        </svg>
        <p className="chico">{fill(t.scan, { nombre: pass.name })}</p>
        <div className="pase-vale-lista">
          <Boton variante="secundario" className="boton-chico" onClick={() => setVoucher(null)}>
            {t.close}
          </Boton>
          <a className="enlace" href={voucher.url} target="_blank" rel="noopener">
            {t.openHere}
          </a>
        </div>
      </div>
    );
  }
  return (
    <details className="pase-vale">
      <summary className="enlace">{t.give}</summary>
      <div className="pase-vale-lista">
        {gifts.map((prize) => (
          <Boton key={prize.id} variante="secundario" className="boton-chico" onClick={() => void give(prize)} aria-disabled={asking || undefined} aria-label={fill(t.giveTo, { premio: prize.name, nombre: pass.name })}>
            {prize.name}
          </Boton>
        ))}
      </div>
      {problem && <p role="alert">{problem}</p>}
    </details>
  );
}
