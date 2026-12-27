"use client";
import { useEffect, useRef } from "react";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { Confirmacion } from "@/lib/pollar-confirmacion.ts";

/** Reemplaza la acción en curso, no agrega una pantalla ni un diálogo encima del formulario. */
export function ConfirmacionPollar({ pedido }: { pedido: Confirmacion }) {
  const t = useT();
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => { region.current?.focus(); }, [pedido]);
  return (
    <div ref={region} tabIndex={-1} role="group" aria-label={t("evento.cuenta.confirmacion.titulo")}>
      <p>
        {pedido.tipo === "autorizacion" && pedido.monto
          ? t("evento.cuenta.confirmacion.autorizacionPaga", { monto: pedido.monto })
          : t(`evento.cuenta.confirmacion.${pedido.tipo}`)}
      </p>
      <div className="fila">
        <Boton type="button" grande onClick={pedido.confirmar}>{t("evento.cuenta.confirmacion.aceptar")}</Boton>
        <Boton type="button" variante="secundario" onClick={pedido.cancelar}>{t("evento.cuenta.confirmacion.cancelar")}</Boton>
      </div>
    </div>
  );
}
