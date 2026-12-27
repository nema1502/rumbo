"use client";
// La vista de cifras de la pantalla en vivo: grande, oscura y con letra enorme. Una cifra de quienes entraron, una por cada
// canje que no es premio (hasta seis), el ranking de la ruta de stands (que no se dibuja sin stands) y el sorteo. Nunca
// muestra correos: el ranking usa el nombre de pila o el alias que cada persona eligió. El proyector solo mira: sin botones
// del sorteo ni enlaces al panel.
import Link from "next/link";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { LogoRumbo } from "@/components/Marca.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { otherLang } from "@/i18n/index.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import type { LiveState, LiveTally } from "@/server/vivo.ts";
import { TarjetaSorteo } from "./TarjetaSorteo.tsx";
import type { Live } from "./useLive.ts";

const MAX_FILAS = 8;
const MIN_FILAS = 3;
// Cuántas cifras de canje caben en la fila: hasta seis; si hay más, el panel las cuenta de a uno.
const MAX_CIFRAS = 6;

interface VistaCifrasProps {
  slug: string;
  live: Live;
  /** Quien organiza maneja el sorteo y va al panel. El proyector solo mira. */
  manages: boolean;
  languageHref: string;
  onIsland(): void;
  onProjector(): void;
}

export function VistaCifras({ slug, live, manages, languageHref, onIsland, onProjector }: VistaCifrasProps) {
  const t = useT();
  const lang = useLang();
  const { state: vivo, connection } = live;
  const { event, route } = vivo;
  // La fecha como en todas las pantallas: "Domingo, 22 de noviembre, 09:00 a 19:00".
  const when = formatEventWhen(lang, event);
  const cifras = vivo.benefits.slice(0, MAX_CIFRAS);
  const canjesDeMas = vivo.benefits.length - cifras.length;

  return (
    <div className="vivo" data-tema="noche">
      <header className="viv-cabecera">
        <div className="viv-marca">
          <LogoRumbo />
          <span>Rumbo</span>
        </div>
        <div className="viv-evento">
          <h1>{event.name}</h1>
          <p>
            {when.date}, {when.time}, {formatEventWhere(event)}
          </p>
        </div>
        <div className="viv-estado">
          <Estado slug={slug} connection={connection} manages={manages} />
          <a className="viv-enlace" href={languageHref} hrefLang={otherLang(lang)} aria-label={t("nav.idiomaAria")}>
            {t("nav.idioma")}
          </a>
          <button type="button" className="viv-enlace viv-enlace-boton" onClick={onIsland} data-arrive>
            {t("mundo.vivo.verIsla")}
          </button>
          {manages && (
            <>
              <button type="button" className="viv-enlace viv-enlace-boton" onClick={onProjector}>
                {t("vivo.proyector.titulo")}
              </button>
              <Link className="viv-enlace" href={`/admin/${slug}`}>
                {t("vivo.volver")}
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Todas en una sola fila: con dos, el ranking y el sorteo se salen del proyector. Con más de tres, más chicas. */}
      <section
        className={cifras.length > 2 ? "viv-cifras viv-cifras-muchas" : "viv-cifras"}
        style={{ "--viv-n": cifras.length + 1 } as CSSProperties}
        aria-label={t("vivo.titulo")}
      >
        <Cifra
          etiqueta={t("vivo.entraron")}
          valor={vivo.entered}
          detalle={vivo.capacity ? t("vivo.deCupo", { total: vivo.capacity }) : t("vivo.deTotal", { total: vivo.issued })}
          tono="verde"
          total={vivo.capacity ?? vivo.issued}
        />
        {/* Una cifra por cada canje que no es premio, con su nombre y su tope; la fila acepta hasta seis. */}
        {cifras.map((canje) => (
          <Entregas key={canje.id} etiqueta={canje.name} tally={canje} tono={canje.kind === "merch" ? "amarillo" : "verde"} />
        ))}
      </section>

      <div className="viv-columnas">
        {/* Sin stands, la tarjeta de la ruta no se dibuja: la columna del sorteo queda sola. */}
        {route.enabled && <Ruta route={route} />}
        <TarjetaSorteo slug={slug} raffle={vivo.raffle} timezone={event.timezone} manages={manages} onChange={live.refresh} onExpired={live.expire} />
      </div>

      <p className="viv-actualiza">
        {connection === "offline" ? t("vivo.sinConexion") : t("vivo.actualiza")}
        {canjesDeMas > 0 && `. ${t("vivo.canjesDeMas", { n: canjesDeMas })}`}
      </p>
    </div>
  );
}

function Estado({ slug, connection, manages }: { slug: string; connection: Live["connection"]; manages: boolean }) {
  const t = useT();
  if (connection === "ok") {
    return (
      <span className="viv-chip viv-chip-vivo">
        <span className="viv-punto" aria-hidden="true" />
        {t("vivo.enVivo")}
      </span>
    );
  }
  if (connection === "offline") return <span className="viv-chip viv-chip-alerta">{t("estado.sinConexion")}</span>;
  return manages ? (
    <Link className="viv-chip viv-chip-alerta" href={`/admin/${slug}`}>
      {t("vivo.sesionVencida")}
    </Link>
  ) : (
    <span className="viv-chip viv-chip-alerta">{t("vivo.proyector.vencido")}</span>
  );
}

function Ruta({ route }: { route: LiveState["route"] }) {
  const t = useT();
  const [caja, filas] = useFilasQueCaben(route.ranking.length);
  const meta = route.target ?? route.standCount;
  return (
    <section className="viv-tarjeta viv-ruta" aria-labelledby="viv-ruta-titulo">
      <div className="viv-tarjeta-cabecera">
        <h2 id="viv-ruta-titulo">{t("vivo.ruta.titulo")}</h2>
        <p>
          {route.target === null
            ? t("vivo.ruta.sinMeta", { total: route.standCount })
            : t("vivo.ruta.meta", { meta: route.target, total: route.standCount })}
        </p>
      </div>
      {route.ranking.length === 0 ? (
        <p className="viv-vacio">{t("vivo.ruta.vacio")}</p>
      ) : (
        <div className="viv-ranking-caja" ref={caja}>
          <ol className="viv-ranking">
            {route.ranking.slice(0, filas).map((row) => (
              <li key={row.rank} className={row.completed ? "viv-completo" : undefined}>
                <span className="viv-puesto">{row.rank}</span>
                <span className="viv-nombre">{row.label ?? t("vivo.anonimo")}</span>
                <span className="viv-avance" role="img" aria-label={t("vivo.ruta.avance", { n: Math.min(row.visited, meta), meta })}>
                  {Array.from({ length: meta }, (_, i) => (
                    <span key={i} className={i < row.visited ? "viv-hito viv-hito-lleno" : "viv-hito"} />
                  ))}
                </span>
                {row.completed ? (
                  <span className="viv-chip viv-chip-ganado">{t("vivo.ruta.completo")}</span>
                ) : (
                  <span className="viv-cuenta">{t("vivo.ruta.avance", { n: row.visited, meta })}</span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      {route.target !== null && <p className="viv-pie">{t("vivo.ruta.completaron", { n: route.completed })}</p>}
    </section>
  );
}

/** Cuántas filas del ranking entran en el alto que sobra: la pantalla no se desplaza, se muestran las que caben. */
function useFilasQueCaben(cuantas: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [filas, setFilas] = useState(MAX_FILAS);
  useLayoutEffect(() => {
    const caja = ref.current;
    if (!caja) return;
    const medir = () => {
      const fila = caja.querySelector("li");
      // En pantallas angostas la caja no limita el alto (se desplaza la página): se muestran todas.
      if (!fila || getComputedStyle(caja).overflowY === "visible") return setFilas(MAX_FILAS);
      const alto = fila.getBoundingClientRect().height;
      if (alto > 0) setFilas(Math.max(MIN_FILAS, Math.min(MAX_FILAS, Math.floor((caja.clientHeight + 1) / alto))));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(caja);
    return () => observador.disconnect();
  }, [cuantas]);
  return [ref, filas] as const;
}

interface CifraProps {
  etiqueta: string;
  valor: number;
  detalle: string;
  tono: "verde" | "amarillo";
  total: number;
}

function Cifra({ etiqueta, valor, detalle, tono, total }: CifraProps) {
  const porcentaje = total > 0 ? Math.min(100, Math.round((valor / total) * 100)) : 0;
  return (
    <div className={`viv-cifra viv-cifra-${tono}`} role="group" aria-label={etiqueta}>
      <span className="viv-cifra-etiqueta">{etiqueta}</span>
      <span className="viv-cifra-valor" key={valor}>
        {valor}
      </span>
      <span className="viv-cifra-detalle">{detalle}</span>
      <div className="viv-barra" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={valor}>
        <span style={{ width: `${porcentaje}%` }} />
      </div>
    </div>
  );
}

/** Entregados y tope de un canje (la cifra de la fila de arriba): "de N" si tiene asignados, o "todavía ninguno". */
function Entregas({ etiqueta, tally: { delivered, granted }, tono }: Pick<CifraProps, "etiqueta" | "tono"> & { tally: LiveTally }) {
  const t = useT();
  const detalle = granted > 0 ? t("vivo.de", { total: granted }) : t("vivo.ninguno");
  return <Cifra etiqueta={etiqueta} valor={delivered} detalle={detalle} tono={tono} total={granted} />;
}
