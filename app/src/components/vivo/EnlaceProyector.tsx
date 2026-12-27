"use client";
// El enlace para la computadora del proyector, que solo ve quien organiza: abre esta misma pantalla sin el panel ni los botones
// del sorteo. Va en un diálogo, para que no quede a la vista si esta pantalla se proyecta.
import { useEffect, useState, type Ref } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import { SCREEN_KEY_QUERY } from "@/lib/pantalla.ts";
import { Dialogo } from "./Dialogo.tsx";

interface EnlaceProyectorProps {
  ref: Ref<HTMLDialogElement>;
  slug: string;
  screenKey: string;
  onExpired(): void;
}

export function EnlaceProyector({ ref, slug, screenKey, onExpired }: EnlaceProyectorProps) {
  const t = useT();
  const [key, setKey] = useState(screenKey);
  const [origin, setOrigin] = useState("");
  const [changing, setChanging] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  const link = `${origin}/vivo/${slug}?${SCREEN_KEY_QUERY}=${key}`;

  /** Un enlace nuevo: el de antes deja de servir en el acto. */
  async function change() {
    if (!window.confirm(t("vivo.proyector.confirmarCambiar"))) return;
    setChanging(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/vivo/${slug}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "screen-link" }),
      });
      if (response.status === 401) return onExpired();
      if (!response.ok) throw new Error(String(response.status));
      setKey(((await response.json()) as { screenKey: string }).screenKey);
    } catch {
      setFailed(true);
    } finally {
      setChanging(false);
    }
  }

  return (
    <Dialogo ref={ref} titulo={t("vivo.proyector.titulo")}>
      <p>{t("vivo.proyector.ayuda")}</p>
      <p className="viv-proyector-enlace">
        <code>{link}</code>
      </p>
      <div className="viv-acciones">
        <BotonCopiar
          texto={link}
          etiqueta={t("vivo.proyector.copiar")}
          listo={t("vivo.proyector.copiado")}
          aria-label={t("vivo.proyector.copiarAria")}
        />
        <button type="button" className="viv-enlace viv-enlace-chico viv-enlace-boton" onClick={() => void change()} disabled={changing}>
          {t("vivo.proyector.cambiar")}
        </button>
        <button type="button" className="viv-enlace viv-enlace-chico viv-enlace-boton" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>
          {t("vivo.proyector.cerrar")}
        </button>
      </div>
      {failed && <p className="viv-chip viv-chip-alerta">{t("vivo.proyector.error")}</p>}
    </Dialogo>
  );
}
