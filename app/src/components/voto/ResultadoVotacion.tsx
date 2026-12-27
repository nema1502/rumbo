"use client";
// El resultado de una votación, a la vista de cualquiera: las barras, los tres números y cómo comprobarlo sin
// confiar en Rumbo. Mientras está abierta se pone al día sola, para dejarla en la pantalla del evento.
import { Aviso, Chip } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import type { BallotView } from "@/lib/voto/tipos.ts";
import { ComoComprobarlo } from "./ComoComprobarlo.tsx";
import { Numeros } from "./Numeros.tsx";
import { useVotacion } from "./useVotacion.ts";
import "./voto.css";

const REFRESCO_MS = 5_000;

/** `initial` es null si la red no contestó al abrir la página: se vuelve a pedir desde acá. */
export function ResultadoVotacion({ id, initial }: { id: string; initial: BallotView | null }) {
  const t = useT();
  const lang = useLang();
  const { ballot, failed } = useVotacion(id, initial, REFRESCO_MS);
  if (!ballot) return <p role="status">{t(failed ? "voto.tarjeta.sinConexion" : "voto.tarjeta.cargando")}</p>;

  const { options, status, event, question } = ballot;
  const total = options.reduce((suma, o) => suma + o.votes, 0);
  const maximo = Math.max(...options.map((o) => o.votes));
  const punteras = options.filter((o) => o.votes === maximo).length;
  const porcentaje = (votes: number) => new Intl.NumberFormat(lang === "es" ? "es-BO" : "en-US", { style: "percent", maximumFractionDigits: 0 }).format(total ? votes / total : 0);

  return (
    <section className="pantalla voto-publica">
      <header className="pantalla-cabecera">
        <p className="voto-publica-sobre">
          <span>{event.name}</span>
          <Chip estado={status === "open" ? "listo" : "neutro"}>{t(status === "open" ? "voto.publica.abierta" : "voto.publica.cerrada")}</Chip>
        </p>
        <h1>{question}</h1>
      </header>
      <div className="pantalla-cuerpo">
        <ul className="tarjeta voto-barras" aria-label={t("voto.publica.titulo")}>
          {options.map((o, i) => (
            <li key={i}>
              <div className="voto-barra-cabeza">
                <span className="voto-barra-nombre">
                  {o.label}
                  {/* Quién gana se dice recién al cerrar: antes, solo se ve cómo va. */}
                  {status === "closed" && total > 0 && o.votes === maximo && <Chip estado="ganado">{t(punteras > 1 ? "voto.publica.empate" : "voto.publica.ganadora")}</Chip>}
                </span>
                <span className="voto-barra-cifra">
                  {o.votes === 1 ? t("voto.publica.voto1") : t("voto.publica.votos", { n: o.votes })}
                  {total > 0 && `, ${porcentaje(o.votes)}`}
                </span>
              </div>
              <div className="voto-barra" aria-hidden="true">
                <span style={{ width: `${total ? (o.votes / total) * 100 : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <Numeros ballot={ballot} t={t} />
        {failed ? <Aviso>{t("voto.publica.sinConexion")}</Aviso> : status === "open" && <p className="apagado chico">{total === 0 ? `${t("voto.publica.sinVotos")} ` : ""}{t("voto.publica.seActualiza")}</p>}
        <ComoComprobarlo ballot={ballot} t={t} />
      </div>
    </section>
  );
}
