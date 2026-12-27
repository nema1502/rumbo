"use client";
// Armar una votación: la pregunta, de dos a treinta y dos opciones y desde cuánta gente se puede votar. Al abrirla ya no se
// cambia, así que se pide confirmar.
import { useState, type FormEvent } from "react";
import { Aviso, Boton, Campo } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

/** El tope del contrato y del servidor (OPTIONS_MAX): alcanza para los equipos de una hackatón. */
const MAX_OPCIONES = 32;
/** Con cinco ya cuesta adivinar un voto, pero alcanza con que unos pocos se pongan de acuerdo: se sugieren diez. */
const MINIMO = { desde: 5, hasta: 1024, sugerido: 10 };

interface Props {
  slug: string;
  equipos: string[];
  onAbierta: () => void;
  onCancelar: () => void;
  onVencida: () => void;
}

export function FormularioVotacion({ slug, equipos, onAbierta, onCancelar, onVencida }: Props) {
  const t = useT();
  const [pregunta, setPregunta] = useState("");
  const [opciones, setOpciones] = useState(["", ""]);
  const [minimo, setMinimo] = useState(String(MINIMO.sugerido));
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function abrir(e: FormEvent) {
    e.preventDefault();
    const question = pregunta.trim();
    const options = opciones.map((o) => o.trim()).filter(Boolean);
    const minEnrolled = Number(minimo);
    if (question.length < 3) return setError(t("voto.panel.error.pregunta"));
    if (options.length < 2) return setError(t("voto.panel.error.opciones"));
    if (new Set(options.map((o) => o.toLowerCase())).size < options.length) return setError(t("voto.panel.error.repetidas"));
    if (!Number.isInteger(minEnrolled) || minEnrolled < MINIMO.desde || minEnrolled > MINIMO.hasta) return setError(t("voto.panel.error.minimo", { min: MINIMO.desde, max: MINIMO.hasta }));
    if (!window.confirm(t("voto.panel.confirmarAbrir"))) return;
    setAbriendo(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/${slug}/votacion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create", question, options, minEnrolled }) });
      if (res.status === 401) return onVencida();
      if (res.ok) return onAbierta();
      const { error: motivo } = (await res.json().catch(() => ({}))) as { error?: string };
      setError(t(motivo === "not_published" || motivo === "too_many" ? `voto.panel.error.${motivo}` : "voto.panel.error.crear"));
    } catch {
      setError(t("voto.panel.error.crear"));
    } finally {
      setAbriendo(false);
    }
  }

  return (
    <form className="voto-form" onSubmit={(e) => void abrir(e)} onChange={() => setError(null)} noValidate>
      <Campo id="voto-pregunta" etiqueta={t("voto.panel.pregunta")} value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={140} placeholder={t("voto.panel.preguntaEjemplo")} autoComplete="off" autoFocus disabled={abriendo} />
      <fieldset disabled={abriendo}>
        <legend>{t("voto.panel.opciones")}</legend>
        {opciones.map((valor, i) => (
          <div key={i} className="voto-form-opcion campo">
            <input aria-label={t("voto.panel.opcion", { n: i + 1 })} placeholder={t("voto.panel.opcion", { n: i + 1 })} value={valor} maxLength={60} autoComplete="off" onChange={(e) => setOpciones(opciones.map((o, j) => (j === i ? e.target.value : o)))} />
            {opciones.length > 2 && (
              <Boton variante="secundario" className="boton-chico" aria-label={t("voto.panel.sacarOpcion", { n: i + 1 })} onClick={() => setOpciones(opciones.filter((_, j) => j !== i))}>
                {t("voto.panel.sacar")}
              </Boton>
            )}
          </div>
        ))}
        <div className="fila">
          {opciones.length < MAX_OPCIONES && (
            <Boton variante="secundario" className="boton-chico" onClick={() => setOpciones([...opciones, ""])}>
              {t("voto.panel.sumarOpcion")}
            </Boton>
          )}
          {equipos.length >= 2 && equipos.length <= MAX_OPCIONES && (
            <Boton variante="secundario" className="boton-chico" onClick={() => setOpciones(equipos)}>
              {t("voto.panel.usarEquipos")}
            </Boton>
          )}
        </div>
        {/* Con más equipos que lugares no se llena sola: dejaría a alguno afuera sin que nadie lo decida. */}
        {equipos.length > MAX_OPCIONES && <p className="apagado chico">{t("voto.panel.muchosEquipos", { n: equipos.length, max: MAX_OPCIONES })}</p>}
      </fieldset>
      <Campo id="voto-minimo" className="voto-form-minimo" etiqueta={t("voto.panel.minimo")} ayuda={t("voto.panel.minimoAyuda")} type="number" inputMode="numeric" min={MINIMO.desde} max={MINIMO.hasta} value={minimo} onChange={(e) => setMinimo(e.target.value)} disabled={abriendo} />
      {error && <Aviso tono="alerta">{error}</Aviso>}
      <div className="fila">
        <Boton type="submit" disabled={abriendo} aria-busy={abriendo}>
          {abriendo ? t("voto.panel.abriendo") : t("voto.panel.abrir")}
        </Boton>
        <Boton variante="secundario" onClick={onCancelar} disabled={abriendo}>
          {t("accion.cancelar")}
        </Boton>
      </div>
    </form>
  );
}
