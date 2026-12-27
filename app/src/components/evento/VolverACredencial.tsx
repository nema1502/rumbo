"use client";
// Solo en el evento de muestra: el botón de las páginas que abre la guía para volver a la credencial de este navegador. Si no hay
// ninguna (alguien llegó por un enlace), queda lo que se le ponga adentro.
import { useEffect, useState, type ReactNode } from "react";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { backToPass, lastPass, type SamplePass } from "@/lib/credencial-prestada.ts";

/** La última credencial de ese evento en este navegador. Se sabe recién con la página ya abierta. */
export function useLastPass(eventId: string): SamplePass | null {
  const [pass, setPass] = useState<SamplePass | null>(null);
  useEffect(() => {
    try {
      setPass(lastPass(localStorage, eventId));
    } catch {
      /* este navegador no deja leer lo guardado */
    }
  }, [eventId]);
  return pass;
}

/** `label`: lo que dice el botón, donde "Volver a tu credencial" no entra en un renglón. */
export function VolverACredencial({ eventId, label, children }: { eventId: string; label?: string | undefined; children?: ReactNode }) {
  const t = useT();
  const pass = useLastPass(eventId);
  if (!pass) return children;
  return (
    <Boton grande onClick={() => backToPass(pass)}>
      {label ?? t("muestra.escaner.volver")}
    </Boton>
  );
}
