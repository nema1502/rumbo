"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/i18n/client.tsx";

export default function Vale() {
  const es = useLang() === "es";
  const [state, setState] = useState<"loading" | "missing" | "ready" | "busy" | "error" | "done">("loading");
  useEffect(() => { setState(location.hash.slice(1) ? "ready" : "missing"); }, []);

  async function claim(e: FormEvent) {
    e.preventDefault();
    const token = location.hash.slice(1);
    if (!token || state === "busy") return;
    setState("busy");
    try {
      const res = await fetch("/api/vales", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }),
      });
      if (!res.ok || (await res.json()).ok !== true) throw new Error();
    } catch {
      setState("error");
      return;
    }
    setState("done");
    history.replaceState(history.state, "", "/vale");
  }

  return (
    <section className="panel" aria-live="polite">
      <h1>{es ? "Vale de un solo uso" : "Single-use voucher"}</h1>
      {state === "missing" && <p>{es ? "Escaneá el QR del vale." : "Scan the voucher QR."}</p>}
      {state === "done" && <p>{es ? "Canje agregado. Mostrá tu credencial en la mesa para retirarlo." : "Benefit added. Show your pass at the desk to redeem it."}</p>}
      {(state === "ready" || state === "busy" || state === "error") && (
        <form onSubmit={claim}>
          <p>{es ? "El canje se agrega solo a la credencial elegida. No se retira todavía." : "This adds the benefit only to the selected pass. It does not redeem it."}</p>
          <button className="boton" disabled={state === "busy"}>{es ? "Confirmar vale" : "Confirm voucher"}</button>
          {state === "error" && <p role="alert">{es ? "No se pudo confirmar. Revisá tu conexión o si ya usaste el vale." : "Could not confirm. Check your connection or whether the voucher was already used."}</p>}
        </form>
      )}
    </section>
  );
}
