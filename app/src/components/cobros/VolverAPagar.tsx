"use client";
// Quien leyó el QR de un stand sin tener credencial se inscribe y vuelve a su cuenta. Al terminar la inscripción vuelve
// solo; si abrió una credencial que ya tenía, se le ofrece. Sin una cuenta esperando en ese evento no dibuja nada.
//
// Antes de volver deja la credencial guardada en este celular, igual que al abrirla: con esa llave se firma el pago.
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { pendingBill } from "@/lib/cobros/este-celular.ts";
import { guardar, type Copia } from "@/lib/credencial-local.ts";
import "./pagar.css";

interface Props {
  slug: string;
  copia: Copia;
  clave: string;
  /** Recién inscripta: vuelve sin preguntar. */
  directo?: boolean;
}

export function VolverAPagar({ slug, copia, clave, directo = false }: Props) {
  const t = useT();
  const [code, setCode] = useState<string | null>(null);
  const yendo = useRef(false);

  const volver = useCallback(
    async (a: string) => {
      if (yendo.current) return;
      yendo.current = true;
      const escribir = () => guardar(localStorage, copia, clave);
      // Mismo turno que CredencialGuardar: dos escrituras a la vez no se pisan.
      await (navigator.locks ? navigator.locks.request("rumbo.credencial.guardar", escribir) : escribir()).catch(() => undefined);
      location.assign(`/pagar/${a}`);
    },
    [copia, clave],
  );

  useEffect(() => {
    const pending = pendingBill(slug);
    setCode(pending);
    if (pending && directo) void volver(pending);
  }, [slug, directo, volver]);

  if (!code) return null;
  return (
    <aside className={`vuelta${directo ? " vuelta-entera" : ""}`}>
      <p role="status">{t(directo ? "cobros.vuelta.volviendo" : "cobros.vuelta.espera")}</p>
      {!directo && (
        <button type="button" className="boton boton-primario" onClick={() => void volver(code)}>
          {t("cobros.vuelta.pagar")}
        </button>
      )}
    </aside>
  );
}
