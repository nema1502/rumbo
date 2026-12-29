"use client";
import { useState, type FormEvent } from "react";
import { useLang } from "@/i18n/client.tsx";
import { drawQr, type QrDrawing } from "@/lib/qr-svg.ts";

type Props = { slug: string; passId: string; benefits: { id: string; name: string }[] } | { codigo: string; benefit: string };

export function DarVale(props: Props) {
  const es = useLang() === "es";
  const [value, setValue] = useState("");
  const [state, setState] = useState<"ready" | "busy" | "error" | QrDrawing>("ready");
  const busy = state === "busy";
  const admin = "slug" in props;
  const valid = admin ? props.benefits.some(b => b.id === value) : !!value.trim();
  const label = es ? "Dar este canje" : "Give this benefit";

  async function issue(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setState("busy");
    try {
      const path = admin ? `admin/${encodeURIComponent(props.slug)}` : `stand/${encodeURIComponent(props.codigo)}`;
      const res = await fetch(`/api/${path}/vales`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(admin ? { passId: props.passId, benefitId: value } : { passId: value.trim() }),
      });
      const token = res.ok && (await res.json()).token;
      if (typeof token !== "string" || !token) throw new Error();
      setState(drawQr(`${location.origin}/vale#${token}`, "Byte"));
    } catch {
      setState("error");
    }
  }

  if (typeof state === "object") return (
    <div style={{ gridColumn: "1 / -1" }}>
      <p>{es ? "Mostrá este QR una sola vez" : "Show this QR once"}: {admin ? props.passId : value.trim()}</p>
      <svg role="img" aria-label={es ? "Vale" : "Voucher"} width="240" viewBox={`0 0 ${state.size} ${state.size}`} style={{ background: "white", display: "block", maxWidth: "100%" }} shapeRendering="crispEdges">
        <path fill="black" d={state.path} />
      </svg>
      <button type="button" className="boton boton-secundario boton-chico" onClick={() => { setValue(""); setState("ready"); }}>
        {es ? "Cerrar" : "Close"}
      </button>
    </div>
  );
  return (
    <details style={{ gridColumn: "1 / -1" }}>
      <summary className="enlace">{label}{!admin && `: ${props.benefit}`}</summary>
      <form className="campo" onSubmit={issue}>
        {admin ? (
          <select aria-label={label} disabled={busy} value={value} onChange={e => setValue(e.target.value)}>
            <option value="">{es ? "Elegí un canje" : "Choose a benefit"}</option>
            {props.benefits.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        ) : (
          <label>{es ? "Código de la credencial" : "Pass ID"}
            <input autoComplete="off" disabled={busy} value={value} onChange={e => setValue(e.target.value)} />
          </label>
        )}
        <button className="boton boton-chico" disabled={busy || !valid}>{es ? "Crear QR del vale" : "Create voucher QR"}</button>
        {state === "error" && <p role="alert">{es ? "No se pudo crear el vale. Revisá la credencial y el cupo." : "Could not issue voucher. Check the pass and stock."}</p>}
      </form>
    </details>
  );
}
