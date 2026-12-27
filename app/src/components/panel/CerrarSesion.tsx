"use client";
// Cerrar sesión: la cuenta de Pollar y la de Rumbo en este navegador (lib/cerrar-sesion.ts), y de vuelta a /admin o a
// donde diga la página. Si la sesión no se pudo cerrar se dice acá, sin irse: en una computadora compartida importa.
import { useState } from "react";
import { Aviso } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { cerrarSesion } from "@/lib/cerrar-sesion.ts";

export function CerrarSesion({ pollarKey, destino = "/admin" }: { pollarKey: string | null; /** A dónde se va después. */ destino?: string }) {
  const t = useT();
  const [cerrando, setCerrando] = useState(false);
  const [fallo, setFallo] = useState(false);

  async function cerrar() {
    if (cerrando) return;
    setCerrando(true);
    setFallo(false);
    if (await cerrarSesion(pollarKey)) {
      window.location.assign(destino);
      return;
    }
    setFallo(true);
    setCerrando(false);
  }

  return (
    <div className="panel-salir">
      <button type="button" className="enlace" onClick={cerrar} disabled={cerrando} aria-busy={cerrando}>
        {cerrando ? t("panel.cuenta.cerrando") : t("panel.cuenta.salir")}
      </button>
      {fallo ? <Aviso tono="alerta">{t("cuenta.salir.error")}</Aviso> : <span className="apagado chico">{t("panel.cuenta.salirAyuda")}</span>}
    </div>
  );
}
