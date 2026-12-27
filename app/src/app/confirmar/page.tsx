"use client";

import { useState } from "react";
import { useT } from "@/i18n/client";

export default function ConfirmarCorreo() {
  const t = useT();
  const [estado, cambiar] = useState<"inicio" | "esperando" | "listo" | "error">("inicio");

  async function confirmar() {
    cambiar("esperando");
    try {
      const respuesta = await fetch("/api/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: window.location.hash.slice(1) }),
      });
      if (respuesta.ok) history.replaceState(null, "", location.pathname + location.search);
      cambiar(respuesta.ok ? "listo" : "error");
    } catch {
      cambiar("error");
    }
  }

  return (
    <main className="contenedor">
      <h1>{t("evento.confirmar.titulo")}</h1>
      {estado === "listo" ? <p role="status">{t("evento.confirmar.listo")}</p> : (
        <>
          {estado === "error" && <p role="alert">{t("evento.confirmar.error")}</p>}
          <button type="button" className="boton boton-primario" disabled={estado === "esperando"} onClick={confirmar}>
            {t("evento.confirmar.boton")}
          </button>
        </>
      )}
    </main>
  );
}
