"use client";
// La votación que quedó elegida al armar la isla, con la pregunta y las opciones ya puestas. No se abre sola: se abre
// cuando alguien toca el botón, o se cambia antes en el formulario de siempre.
import { useState } from "react";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { T } from "@/i18n/index.ts";
import type { BallotTopic } from "@/world/types.ts";
import { MAX_OPCIONES, MINIMO, abrirVotacion } from "./abrir.ts";

/** Cuántas opciones trae escritas la charla o el próximo tema (mundo.votacion.<tema>.1 a .3). */
const OPCIONES_ESCRITAS = 3;

export interface Propuesta {
  pregunta: string;
  opciones: string[];
}

/** El mejor proyecto se elige entre los equipos del evento, a medida que se arman. Lo demás viene escrito. */
export function propuestaDe(tema: BallotTopic, equipos: string[], t: T): Propuesta {
  const opciones = tema === "project" ? equipos : Array.from({ length: OPCIONES_ESCRITAS }, (_, i) => t(`mundo.votacion.${tema}.${i + 1}`));
  return { pregunta: t(`mundo.votacion.${tema}`), opciones };
}

interface Props {
  slug: string;
  propuesta: Propuesta;
  onAbierta: () => void;
  onCambiar: () => void;
  onVencida: () => void;
}

export function PropuestaVotacion({ slug, propuesta: { pregunta, opciones }, onAbierta, onCambiar, onVencida }: Props) {
  const t = useT();
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = opciones.length < 2;
  const sobran = opciones.length > MAX_OPCIONES;

  async function abrir() {
    if (!window.confirm(t("voto.panel.confirmarAbrir"))) return;
    setAbriendo(true);
    setError(null);
    const salida = await abrirVotacion(slug, { question: pregunta, options: opciones, minEnrolled: MINIMO.sugerido });
    setAbriendo(false);
    if (salida === "abierta") onAbierta();
    else if (salida === "vencida") onVencida();
    else setError(t(salida.error));
  }

  return (
    <div className="voto-panel-una">
      <h3>{pregunta}</h3>
      {faltan && <p className="apagado chico">{t("mundo.votacion.faltan")}</p>}
      {sobran && <p className="apagado chico">{t("voto.panel.muchosEquipos", { n: opciones.length, max: MAX_OPCIONES })}</p>}
      {!faltan && !sobran && (
        <ul className="voto-propuesta">
          {opciones.map((opcion) => (
            <li key={opcion}>{opcion}</li>
          ))}
        </ul>
      )}
      <div className="fila">
        {!faltan && !sobran && (
          <Boton className="boton-chico" onClick={() => void abrir()} disabled={abriendo} aria-busy={abriendo}>
            {t(abriendo ? "voto.panel.abriendo" : "voto.panel.abrir")}
          </Boton>
        )}
        <Boton variante="secundario" className="boton-chico" onClick={onCambiar} disabled={abriendo}>
          {t("mundo.votacion.cambiar")}
        </Boton>
      </div>
      {error && <Aviso tono="alerta">{error}</Aviso>}
    </div>
  );
}
