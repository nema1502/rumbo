"use client";
// Una votación a la vista de cualquiera. Abierta muestra cuántos votaron y nada más: con las barras a la vista, quien
// está al lado tuyo sabría qué votaste al ver cuál sube, y la gente votaría a la que va ganando. Cerrada, el resultado
// de la más votada a la menos votada, y cómo comprobarlo. Se pone al día sola, para dejarla en la pantalla del evento.
import { Aviso, Chip } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { byVotes, votesOf, winners } from "@/lib/voto/resultado.ts";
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
  const total = options.reduce((suma, o) => suma + votesOf(o), 0);
  const ganadoras = winners(options);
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
        {status === "open" ? (
          <ul className="tarjeta voto-lista" aria-label={t("voto.panel.opciones")}>
            {options.map((o, i) => (
              <li key={i}>{o.label}</li>
            ))}
          </ul>
        ) : (
          <ul className="tarjeta voto-barras" aria-label={t("voto.publica.titulo")}>
            {byVotes(options).map((o) => (
              <li key={o.label}>
                <div className="voto-barra-cabeza">
                  <span className="voto-barra-nombre">
                    {o.label}
                    {ganadoras.includes(o) && <Chip estado="ganado">{t(ganadoras.length > 1 ? "voto.publica.empate" : "voto.publica.ganadora")}</Chip>}
                  </span>
                  <span className="voto-barra-cifra">
                    {o.votes === 1 ? t("voto.publica.voto1") : t("voto.publica.votos", { n: votesOf(o) })}
                    {total > 0 && `, ${porcentaje(votesOf(o))}`}
                  </span>
                </div>
                <div className="voto-barra" aria-hidden="true">
                  <span style={{ width: `${total ? (votesOf(o) / total) * 100 : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <Numeros ballot={ballot} t={t} />
        {failed ? <Aviso>{t("voto.publica.sinConexion")}</Aviso> : (status === "open" || total === 0) && <p className="apagado">{t(status === "open" ? "voto.publica.alCerrar" : "voto.publica.sinVotos")}</p>}
        {status === "open" && <p className="apagado">{t("voto.publica.parcial")}</p>}
        <ComoComprobarlo ballot={ballot} t={t} />
      </div>
    </section>
  );
}
