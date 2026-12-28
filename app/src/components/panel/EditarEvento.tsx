"use client";
import { useState, type FormEvent } from "react";
import { Aviso, Boton, Campo, Tarjeta } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import type { PanelState } from "@/server/panel.ts";

const errors: Record<string, string> = {
  name: "kit.datos.errorNombre",
  place: "kit.datos.errorCiudad",
  venue: "mundo.guardar.venue",
  description: "panel.editar.errorDescripcion",
  date: "kit.datos.errorFecha",
  ends: "kit.armar.errorTermina",
  endsTooLate: "kit.armar.errorTerminaLejos",
  changed: "panel.editar.cambiado",
  unavailable: "panel.editar.listaNoDisponible",
};

export function EditarEvento({ state, refetch }: { state: PanelState; refetch: () => Promise<void> }) {
  const t = useT();
  const lang = useLang();
  // Las actualizaciones del panel no pisan lo escrito ni la versión que se está editando.
  const [edit, setEdit] = useState<PanelState["edit"] | null>(null);
  const [expiry, setExpiry] = useState<number>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { slug, timezone } = state.event;

  function reset() {
    setExpiry(undefined);
    setError("");
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit || busy) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    reset();
    try {
      const res = await fetch(`/api/admin/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, listOnly: fields.listOnly === "on", version: edit.version, confirmExpiry: expiry }),
      });
      const result = await res.json();
      if (res.ok) {
        setEdit(null);
        await refetch();
      } else if (result.error === "expiry") {
        setExpiry(result.expiresAt);
      } else {
        setError(res.status === 401 ? "panel.sesionVencidaCorta" : errors[result.error] ?? "kit.armar.errorGeneral");
      }
    } catch {
      setError("kit.armar.errorGeneral");
    } finally {
      setBusy(false);
    }
  }

  if (!edit) return (
    <div>
      <Boton variante="secundario" disabled={busy} onClick={() => setEdit(state.edit)}>{t("panel.editar")}</Boton>
    </div>
  );
  return (
    <Tarjeta>
      <form className="kit-form" onSubmit={save} onChange={reset}>
        <h2>{t("panel.editar")}</h2>
        <Campo id="editar-nombre" name="name" etiqueta={t("kit.datos.nombre")} defaultValue={edit.name} required minLength={3} maxLength={80} disabled={busy} />
        <Campo id="editar-descripcion" etiqueta={t("panel.editar.descripcion")}>
          <textarea id="editar-descripcion" name="description" defaultValue={edit.description} maxLength={Math.max(2000, edit.description.length)} disabled={busy} />
        </Campo>
        <p className="chico">{t("panel.editar.zona", { zona: timezone })}</p>
        <div className="kit-form-par">
          <Campo id="editar-inicio" type="datetime-local" name="startsAtLocal" etiqueta={t("kit.datos.cuando")} defaultValue={edit.startsAtLocal} required disabled={busy} />
          <Campo id="editar-final" type="datetime-local" name="endsAtLocal" etiqueta={t("kit.armar.termina")} defaultValue={edit.endsAtLocal} disabled={busy} />
        </div>
        <div className="kit-form-par">
          <Campo id="editar-ciudad" name="place" etiqueta={t("kit.datos.ciudad")} defaultValue={edit.place} required maxLength={80} disabled={busy} />
          <Campo id="editar-lugar" name="venue" etiqueta={t("kit.datos.lugar")} defaultValue={edit.venue} maxLength={Math.max(80, edit.venue.length)} disabled={busy} />
        </div>
        <label>
          <input type="checkbox" name="listOnly" defaultChecked={edit.listOnly} disabled={busy} /> {t("panel.editar.porLista")}
        </label>
        <p className="chico">{t("panel.editar.porListaAyuda")}</p>
        {state.listOnlyByEnv && <Aviso>{t("panel.editar.porListaServidor")}</Aviso>}
        {error && <Aviso tono="alerta">{t(error)}</Aviso>}
        {expiry !== undefined && (
          <Aviso tono="alerta">
            {t("panel.editar.vence", { fecha: new Date(expiry).toLocaleString(lang, { timeZone: timezone, dateStyle: "long", timeStyle: "short" }), zona: timezone })}
          </Aviso>
        )}
        <div className="fila">
          <Boton type="submit" disabled={busy}>{t(expiry === undefined ? "accion.guardar" : "panel.editar.confirmar")}</Boton>
          <Boton variante="secundario" disabled={busy} onClick={() => { reset(); setEdit(null); }}>{t("accion.cancelar")}</Boton>
        </div>
      </form>
    </Tarjeta>
  );
}
