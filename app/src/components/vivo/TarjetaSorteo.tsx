"use client";
// El sorteo en la pantalla en vivo: cuántas personas participan y la lista congelada, con su hora y su huella. Quien organiza
// la congela y la exporta desde acá; el proyector solo la muestra. Desde que se congela, la lista que se proyecta es la que se
// sortea, aunque alguien entre después.
import { useId, useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import type { FrozenRaffle, LiveState } from "@/server/vivo.ts";

interface TarjetaSorteoProps {
  slug: string;
  raffle: LiveState["raffle"];
  timezone: string;
  /** Congelar, descongelar y exportar son de quien organiza. */
  manages: boolean;
  /** La lista cambió: hay que volver a pedir los números. */
  onChange(): Promise<void>;
  onExpired(): void;
}

export function TarjetaSorteo({ slug, raffle, timezone, manages, onChange, onExpired }: TarjetaSorteoProps) {
  const t = useT();
  const titleId = useId();
  const [includeAll, setIncludeAll] = useState(false);
  const [changing, setChanging] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Congela la lista de este momento, o vuelve a la viva. */
  async function change(action: "freeze" | "thaw") {
    setChanging(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/vivo/${slug}/sorteo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "freeze" ? { action, all: includeAll } : { action }),
      });
      if (response.status === 401) return onExpired();
      if (!response.ok) throw new Error(String(response.status));
      await onChange();
    } catch {
      setFailed(true);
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
    <section className="viv-tarjeta viv-sorteo" aria-labelledby={titleId}>
      <div className="viv-tarjeta-cabecera">
        <h2 id={titleId}>{t("vivo.sorteo.titulo")}</h2>
      </div>
      <div className="viv-sorteo-fila">
        <p className="viv-sorteo-cifra" key={taking}>
          {taking}
        </p>
        <p className="viv-sorteo-texto">
          {t(taking === 0 ? "vivo.sorteo.ninguna" : taking === 1 ? "vivo.sorteo.participa1" : "vivo.sorteo.participan")}
        </p>
      </div>
      {frozen && <Congelada frozen={frozen} timezone={timezone} />}
      {!frozen && manages && (
        <label className="viv-opcion">
          <input type="checkbox" checked={includeAll} onChange={(e) => setIncludeAll(e.target.checked)} disabled={changing} />
          <span>{t("vivo.sorteo.todos")}</span>
        </label>
      )}
      {manages && (
        <div className="viv-acciones">
          {frozen ? (
            <button type="button" className="viv-enlace viv-enlace-chico viv-enlace-boton" onClick={() => void change("thaw")} disabled={changing}>
              {t("vivo.sorteo.descongelar")}
            </button>
          ) : (
            <button type="button" className="viv-boton" onClick={() => void change("freeze")} disabled={changing}>
              {changing ? t("vivo.sorteo.congelando") : t("vivo.sorteo.congelar")}
            </button>
          )}
          <a className={frozen ? "viv-boton" : "viv-enlace viv-enlace-chico"} href={file({})} download>
            {t("vivo.sorteo.exportar")}
          </a>
          <a className="viv-enlace viv-enlace-chico" href={file({ formato: "csv" })} download>
            {t("vivo.sorteo.csv")}
          </a>
        </div>
      )}
      {failed && <p className="viv-chip viv-chip-alerta">{t("vivo.sorteo.error")}</p>}
      <p className="viv-pie">{frozen ? t("vivo.sorteo.nota") : `${t("vivo.sorteo.soloAsistentes")} ${t("vivo.sorteo.nota")}`}</p>
    </section>
  );
}

/** La lista que se sortea: a qué hora quedó, cuántas personas tiene y su huella, para comprobarla después. */
function Congelada({ frozen, timezone }: { frozen: FrozenRaffle; timezone: string }) {
  const t = useT();
  const lang = useLang();
  const { at, total, sha256 } = frozen;
  const hora = formatDate(lang, at, timezone, { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="viv-congelada" aria-live="polite">
      <p className="viv-congelada-texto">{t(total === 1 ? "vivo.sorteo.congelada1" : "vivo.sorteo.congelada", { hora, n: total })}</p>
      <p className="viv-huella">
        <span className="viv-huella-etiqueta">{t("vivo.sorteo.huella")}</span> <code>{sha256}</code>
      </p>
      <p className="viv-pie">{t("vivo.sorteo.notaCongelada")}</p>
    </div>
  );
}
