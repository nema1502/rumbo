"use client";
// La votación que quedó elegida al armar la isla, con la pregunta y las opciones ya puestas. No se abre sola: se abre
// cuando alguien toca el botón, o se cambia antes en el formulario de siempre.
import { useState } from "react";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { MINIMO_ANOTADOS } from "@/lib/voto/minimo.ts";
import { MAX_OPCIONES, abrirVotacion } from "./abrir.ts";
import type { Propuesta } from "./propuesta.ts";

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
  const lista = !faltan && !sobran;

  async function abrir() {
    if (abriendo || !window.confirm(t("voto.panel.confirmarAbrir"))) return;
    setAbriendo(true);
    setError(null);
    const salida = await abrirVotacion(slug, { question: pregunta, options: opciones, minEnrolled: MINIMO_ANOTADOS.desde });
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
      {lista && (
        <>
          <ul className="voto-propuesta">
            {opciones.map((opcion) => (
              <li key={opcion}>{opcion}</li>
            ))}
          </ul>
          <p className="apagado chico">{t("voto.panel.faltan", { min: MINIMO_ANOTADOS.desde })}</p>
        </>
      )}
      <div className="fila">
        {lista && (
          // Mientras se abre no se apaga del todo: un botón apagado pierde el foco de quien lo tocó con el teclado.
          <Boton className="boton-chico" onClick={() => void abrir()} aria-disabled={abriendo} aria-busy={abriendo}>
            {t(abriendo ? "voto.panel.abriendo" : "voto.panel.abrir")}
          </Boton>
        )}
        <Boton variante="secundario" className="boton-chico" onClick={onCambiar} disabled={abriendo}>
          {t(faltan ? "mundo.votacion.escribir" : "mundo.votacion.cambiar")}
        </Boton>
      </div>
      {error && <Aviso tono="alerta">{error}</Aviso>}
    </div>
  );
}
