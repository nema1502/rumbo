"use client";

import { useState } from "react";
import { Person } from "@/components/scene/Person.tsx";
import { useT } from "@/i18n/client.tsx";
import type { ProfileEditor, ProfileInput } from "@/lib/perfil.ts";
import "./perfil.css";

const fields = [["name", 60], ["bio", 140], ["community", 80]] as const;
const empty: ProfileInput = { name: "", bio: "", community: "", passIds: [], eventIds: [] };

type Status = "cargando" | "guardado" | "apagado" | "invalido" | "error" | null;

export function Editor({ initial, account }: { initial: ProfileEditor | null; account: string }) {
  const t = useT();
  const [input, setInput] = useState<ProfileInput>(() => {
    if (!initial?.enabled) return empty;
    const { name, bio, community, passIds, eventIds } = initial;
    return { name, bio, community, passIds, eventIds };
  });
  const [href, setHref] = useState(initial?.enabled ? initial.href : null);
  const [activation, setActivation] = useState(initial?.activation ?? "new");
  const [consent, setConsent] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const busy = status === "cargando";
  const error = status === "error" || status === "invalido";

  function change(patch: Partial<ProfileInput>) {
    setStatus(null);
    setInput({ ...input, ...patch });
  }

  async function send(method: "PUT" | "DELETE") {
    if (busy || (method === "PUT" && !href && !consent)) return;
    setDisabling(method === "DELETE");
    setStatus("cargando");
    const publish = method === "PUT";
    try {
      const headers = new Headers({ "x-rumbo-account": account });
      if (publish) {
        headers.set("Content-Type", "application/json");
        headers.set("x-rumbo-profile", href ?? activation);
      }
      const response = await fetch("/api/cuenta/perfil", {
        method, headers, body: publish ? JSON.stringify(input) : undefined,
      });
      if (!response.ok) {
        setStatus(response.status === 400 ? "invalido" : "error");
        return;
      }
      const result = await response.json();
      if (result.ok !== true || (publish ? typeof result.href !== "string" || !result.href.startsWith("/perfil/") : result.href !== null)) {
        setStatus("error");
        return;
      }
      setHref(result.href);
      setConsent(false);
      if (!publish) {
        setInput(empty);
        setActivation(response.headers.get("x-rumbo-profile") ?? "");
      }
      setStatus(publish ? "guardado" : "apagado");
    } catch {
      setStatus("error");
    }
  }

  function choices(field: "passIds" | "eventIds", items: ProfileEditor["events"]) {
    const selected = input[field];
    return (
      <fieldset disabled={busy}>
        <legend>{t(field === "passIds" ? "perfil.insignias" : "perfil.organizados")}</legend>
        {!items.length && <p>{t(field === "passIds" ? "perfil.sinInsignias" : "perfil.sinEventos")}</p>}
        {items.map(({ id, name }) => (
          <label key={id} className="perfil-choice">
            <input
              type="checkbox"
              checked={selected.includes(id)}
              onChange={(e) => change({ [field]: e.target.checked ? [...selected, id] : selected.filter((value) => value !== id) })}
            />
            <span data-dato>{name}</span>
          </label>
        ))}
      </fieldset>
    );
  }

  const feedback = status && t(`perfil.${status}`);
  const feedbackClass = error ? "campo-error" : undefined;
  return (
    <article className="perfil perfil-editor">
      <header className="perfil-header">
        <div>
          <a className="enlace" href="/cuenta">{t("nav.cuenta")}</a>
          <h1>{t("perfil.titulo")}</h1>
        </div>
        {input.name.trim() && <Person className="perfil-person" seed={input.name.trim()} pose="wave" />}
      </header>
      <p>{t("perfil.aviso")}</p>
      <p>{t("perfil.privado")} <a className="enlace" href="/privacidad" target="_blank" rel="noopener">{t("nav.privacidad")}</a></p>
      {!initial && <p>{t("perfil.noDisponible")} <a className="enlace" href="/cuenta/perfil">{t("perfil.recargar")}</a></p>}
      <div className="fila">
        {initial && !href && !status && <strong>{t("perfil.apagado")}</strong>}
        {href && <a className="enlace" href={href}>{t("perfil.ver")}</a>}
        {(href || (!initial && status !== "apagado") || status === "error") && (
          <button type="button" className="boton boton-secundario" disabled={busy} onClick={() => send("DELETE")}>{t("perfil.apagar")}</button>
        )}
      </div>
      <div role="status" className={feedbackClass}>{disabling && feedback}</div>
      {initial && (
        <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); return send("PUT"); }}>
          {fields.map(([field, limit]) => (
            <label key={field} className="campo">
              <span className="campo-etiqueta">{t(`perfil.${field}`)}</span>
              <input
                required={field === "name"} maxLength={limit} disabled={busy}
                value={input[field]} onChange={(e) => change({ [field]: e.target.value })}
              />
            </label>
          ))}
          {choices("passIds", initial.passes)}
          {choices("eventIds", initial.events)}
          {!href && (
            <label className="perfil-choice">
              <input type="checkbox" required disabled={busy} checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              {t("perfil.acepto")}
            </label>
          )}
          <button className="boton boton-primario boton-grande" disabled={busy} type="submit">
            {t(href ? "perfil.actualizar" : "perfil.publicar")}
          </button>
        </form>
      )}
      <div className="fila">
        <span role="status" className={feedbackClass}>{!disabling && feedback}</span>
        {status === "guardado" && href && <a className="enlace" href={href}>{t("perfil.ver")}</a>}
      </div>
    </article>
  );
}
