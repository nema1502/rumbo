"use client";
// El sorteo, para quien organiza: cuántas personas participan, y cerrar la lista. Desde que se cierra, la lista que se proyecta
// es la que se sortea, aunque alguien entre después. Con qué se la comprueba está atrás de un toque.
import { useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import type { LiveState } from "@/server/vivo.ts";

interface TarjetaSorteoProps {
  slug: string;
  raffle: LiveState["raffle"];
  timezone: string;
  /** La lista cambió: hay que volver a pedir los números. */
  onChange(): Promise<void>;
  onExpired(): void;
}

export function TarjetaSorteo({ slug, raffle, timezone, onChange, onExpired }: TarjetaSorteoProps) {
  const t = useT();
  const lang = useLang();
  const [includeAll, setIncludeAll] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<"vivo.sorteo.error" | "vivo.sorteo.ganador" | null>(null);

  /** Congela la lista de este momento, o vuelve a la viva. */
  async function change(action: "freeze" | "thaw") {
    setChanging(true);
    setError(null);
    try {
      const response = await fetch(`/api/vivo/${slug}/sorteo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "freeze" ? { action, all: includeAll } : { action }),
      });
      if (response.status === 401) return onExpired();
      if (response.status === 409) return setError("vivo.sorteo.ganador");
      if (!response.ok) throw new Error(String(response.status));
      await onChange();
    } catch {
      setError("vivo.sorteo.error");
    } finally {
      setChanging(false);
    }
  }

  const { frozen } = raffle;
  const taking = frozen ? frozen.total : raffle.eligible;
  const all = !frozen && includeAll;
  const file = (query: Record<string, string>) => {
    const text = new URLSearchParams({ ...query, ...(all ? { todos: "1" } : {}) }).toString();
    return `/api/vivo/${slug}/sorteo${text && `?${text}`}`;
  };

  return (
    <div className="viv-sorteo">
      <p className="viv-sorteo-cifra" aria-live="polite">
        <strong key={taking}>{taking}</strong> {t(taking === 1 ? "vivo.sorteo.participa1" : "vivo.sorteo.participan")}{" "}
        {frozen && <small>{t("vivo.sorteo.cerrada", { hora: formatDate(lang, frozen.at, timezone, { hour: "2-digit", minute: "2-digit" }) })}</small>}
      </p>
      {!frozen && (
        <label className="viv-opcion">
          <input type="checkbox" checked={includeAll} onChange={(e) => setIncludeAll(e.target.checked)} disabled={changing} />
          <span>{t("vivo.sorteo.todos")}</span>
        </label>
      )}
      <div className="viv-acciones">
        {frozen ? (
          <a className="viv-boton" href={file({})} download>
            {t("vivo.sorteo.exportar")}
          </a>
        ) : (
          <button type="button" className="viv-boton" onClick={() => void change("freeze")} disabled={changing}>
            {t("vivo.sorteo.cerrar")}
          </button>
        )}
        {frozen && (
          <button type="button" className="viv-enlace" onClick={() => void change("thaw")} disabled={changing}>
            {t("vivo.sorteo.abrir")}
          </button>
        )}
      </div>
      {error && <p role="alert">{t(error)}</p>}
      <details>
        <summary>{t("vivo.sorteo.como")}</summary>
        <p>{t("vivo.sorteo.nota")}</p>
        {frozen && (
          <p className="viv-huella">
            {t("vivo.sorteo.huella")} <code>{frozen.sha256}</code>
          </p>
        )}
        <p className="viv-acciones">
          {!frozen && (
            <a className="viv-enlace" href={file({})} download>
              {t("vivo.sorteo.exportar")}
            </a>
          )}
          <a className="viv-enlace" href={file({ formato: "csv" })} download>
            {t("vivo.sorteo.csv")}
          </a>
        </p>
      </details>
    </div>
  );
}
