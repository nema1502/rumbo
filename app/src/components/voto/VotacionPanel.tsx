"use client";
// Las votaciones en el panel: armar una (la pregunta, las opciones, el mínimo), o abrir la que quedó elegida en la isla,
// ver cuántos entraron, se anotaron y votaron, compartir el resultado y cerrarla. Pide sola la lista del evento; donde no
// hay votaciones, no aparece.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { Aviso, Boton, Chip, Tarjeta } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { winners } from "@/lib/voto/resultado.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";
import type { BallotTopic } from "@/world/types.ts";
import { FormularioVotacion } from "./FormularioVotacion.tsx";
import { Numeros } from "./Numeros.tsx";
import { propuestaDe } from "./propuesta.ts";
import { PropuestaVotacion } from "./PropuestaVotacion.tsx";
import { useVotacion } from "./useVotacion.ts";
import "./voto.css";

/** Lo que el panel sabe de cada votación. Los números se leen aparte, de lo público. */
interface Votacion {
  id: string;
  question: string;
  minEnrolled: number;
  status: "open" | "closed";
}

const REFRESCO_MS = 8_000;

interface Props {
  slug: string;
  equipos: string[];
  /** Lo que se eligió votar al armar la isla. Null si no se eligió nada. */
  tema: BallotTopic | null;
  onVencida: () => void;
}

export function VotacionPanel({ slug, equipos, tema, onVencida }: Props) {
  const t = useT();
  const [lista, setLista] = useState<{ available: boolean; ballots: Votacion[] } | null>(null);
  const [armando, setArmando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  const traer = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/${slug}/votacion`, { cache: "no-store" });
      if (res.ok) setLista((await res.json()) as { available: boolean; ballots: Votacion[] });
    } catch {
      /* sin conexión: el panel ya lo avisa, y la tarjeta aparece al recargar */
    }
  }, [slug]);
  useEffect(() => {
    void traer();
  }, [traer]);

  if (!lista || (!lista.available && lista.ballots.length === 0)) return null;
  // La propuesta es para la primera: con una ya abierta, la que sigue se arma de cero.
  const propuesta = tema && lista.available && lista.ballots.length === 0 ? propuestaDe(tema, equipos, t) : null;
  // Lo que tenía el foco desaparece: pasa al título, y se sigue desde ahí.
  const alCerrar = () => {
    setArmando(false);
    titulo.current?.focus({ preventScroll: true });
  };
  const alAbrir = () => {
    alCerrar();
    void traer();
  };
  return (
    <Tarjeta className="voto-panel">
      <h2 ref={titulo} tabIndex={-1} className="a-la-vista">
        {t("voto.panel.titulo")}
      </h2>
      <p className="chico">{t("voto.panel.ayuda")}</p>
      {lista.ballots.length > 0 && (
        <ul className="voto-panel-lista">
          {lista.ballots.map((v) => (
            <FilaVotacion key={v.id} slug={slug} votacion={v} onCerrada={traer} onVencida={onVencida} />
          ))}
        </ul>
      )}
      {armando ? (
        <FormularioVotacion slug={slug} equipos={equipos} inicial={propuesta} onVencida={onVencida} onCancelar={alCerrar} onAbierta={alAbrir} />
      ) : propuesta ? (
        <PropuestaVotacion slug={slug} propuesta={propuesta} onVencida={onVencida} onCambiar={() => setArmando(true)} onAbierta={alAbrir} />
      ) : (
        lista.available && (
          <Boton variante="secundario" className="boton-chico" onClick={() => setArmando(true)}>
            {t(lista.ballots.length > 0 ? "voto.panel.nueva" : "voto.panel.armar")}
          </Boton>
        )
      )}
    </Tarjeta>
  );
}

function FilaVotacion({ slug, votacion, onCerrada, onVencida }: { slug: string; votacion: Votacion; onCerrada: () => Promise<void>; onVencida: () => void }) {
  const t = useT();
  const { ballot, failed, refresh } = useVotacion(votacion.id, null, REFRESCO_MS);
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState(false);
  const abierta = votacion.status === "open" && ballot?.status !== "closed";
  const resultado = `/votacion/${encodeURIComponent(votacion.id)}`;

  async function cerrar() {
    const { voted = 0, enrolled = 0 } = ballot ?? {};
    const aviso = t("voto.panel.confirmarCerrar", { votaron: voted, anotados: enrolled });
    const faltan = enrolled - voted;
    if (!window.confirm(faltan > 0 ? `${aviso} ${t("voto.panel.faltanVotar", { n: faltan })}` : aviso)) return;
    setCerrando(true);
    setError(false);
    try {
      const res = await fetch(`/api/admin/${slug}/votacion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "close", ballotId: votacion.id }) });
      if (res.status === 401) return onVencida();
      if (!res.ok) return setError(true);
      await Promise.all([onCerrada(), refresh()]);
    } catch {
      setError(true);
    } finally {
      setCerrando(false);
    }
  }

  return (
    <li className="voto-panel-una">
      <div className="voto-panel-cabeza">
        <h3>{votacion.question}</h3>
        <Chip estado={abierta ? "listo" : "neutro"}>{t(abierta ? "voto.panel.abierta" : "voto.panel.cerrada")}</Chip>
      </div>
      {ballot && !abierta && <Ganadora ballot={ballot} />}
      {ballot && <Numeros ballot={ballot} t={t} />}
      {ballot && abierta && ballot.enrolled < ballot.minEnrolled && <p className="apagado chico">{t("voto.panel.faltan", { min: ballot.minEnrolled })}</p>}
      {abierta && <p className="apagado chico">{t("voto.panel.tiempo")}</p>}
      {failed && !ballot && <p className="apagado chico">{t("voto.panel.error.cargar")}</p>}
      <div className="fila">
        <Link className="boton boton-secundario boton-chico" href={resultado} prefetch={false}>
          {t(abierta ? "voto.panel.verPagina" : "voto.panel.verResultado")}
        </Link>
        <BotonCopiar texto={() => new URL(resultado, window.location.origin).toString()} etiqueta={t("voto.panel.copiar")} listo={t("voto.panel.copiado")} />
        {abierta && (
          <Boton variante="secundario" className="boton-chico" onClick={() => void cerrar()} disabled={cerrando || !ballot} aria-busy={cerrando}>
            {cerrando ? t("voto.panel.cerrando") : t("voto.panel.cerrar")}
          </Boton>
        )}
      </div>
      {error && <Aviso tono="alerta">{t("voto.panel.error.cerrar")}</Aviso>}
    </li>
  );
}

/** Quién ganó, para anunciarlo sin salir del panel. */
function Ganadora({ ballot }: { ballot: BallotView }) {
  const t = useT();
  const lang = useLang();
  const ganadoras = winners(ballot.options);
  if (ganadoras.length === 0) return <p>{t("voto.publica.sinVotos")}</p>;
  const [{ label, votes }] = ganadoras;
  const nombres = new Intl.ListFormat(lang === "es" ? "es" : "en").format(ganadoras.map((o) => o.label));
  return (
    <p>
      <strong>{ganadoras.length > 1 ? t("voto.panel.empate", { opciones: nombres }) : t("voto.panel.gano", { opcion: label })}</strong> {t(ganadoras.length > 1 ? "voto.panel.empateVotos" : "voto.panel.ganoVotos", { n: votes ?? 0, total: ballot.voted })}
    </p>
  );
}
