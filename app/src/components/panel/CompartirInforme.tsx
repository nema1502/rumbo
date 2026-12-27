"use client";
// Pasarle el informe a quien auspicia: un enlace que abre solo estos números, sin clave y sin cuenta, y que se puede
// cortar (/api/admin/<evento>/informe). Va debajo del informe, en el panel; quien lo recibe no lo ve.
import { useState } from "react";
import { Aviso, Boton, Tarjeta } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { BotonCopiar } from "./BotonCopiar.tsx";

export function CompartirInforme({ slug, inicial }: { slug: string; inicial: string | null }) {
  const t = useT();
  const [path, setPath] = useState(inicial);
  const [mandando, setMandando] = useState(false);
  const [error, setError] = useState(false);

  async function mandar(action: "share" | "stop") {
    setMandando(true);
    setError(false);
    try {
      const res = await fetch(`/api/admin/${encodeURIComponent(slug)}/informe`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      if (!res.ok) throw new Error(String(res.status));
      setPath(((await res.json()) as { path: string | null }).path);
    } catch {
      setError(true);
    } finally {
      setMandando(false);
    }
  }

  return (
    <Tarjeta className="compartir-panel no-imprimir">
      <h2>{t("panel.informe.compartir.titulo")}</h2>
      <p className="chico">{t(path ? "panel.informe.compartir.abierto" : "panel.informe.compartir.ayuda")}</p>
      {error && <Aviso tono="alerta">{t("panel.compartir.error")}</Aviso>}
      {path ? (
        <div className="compartir-enlace">
          <a className="enlace" href={path} target="_blank" rel="noopener">
            {t("panel.informe.compartir.ver")}
          </a>
          <BotonCopiar texto={() => `${window.location.origin}${path}`} etiqueta={t("panel.compartir.copiar")} listo={t("panel.puestos.copiado")} />
          <Boton variante="secundario" className="boton-chico" onClick={() => void mandar("stop")} disabled={mandando} aria-busy={mandando || undefined}>
            {t("panel.informe.compartir.cortar")}
          </Boton>
        </div>
      ) : (
        <Boton variante="secundario" className="boton-chico" onClick={() => void mandar("share")} disabled={mandando} aria-busy={mandando || undefined}>
          {t("panel.informe.compartir.pedir")}
        </Boton>
      )}
    </Tarjeta>
  );
}
