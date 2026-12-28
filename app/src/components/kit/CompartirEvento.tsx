"use client";
// Compartir el evento recién publicado. En un celular abre las aplicaciones de la persona, que es por donde se va a mandar; en una
// computadora copia el enlace.
import { useEffect, useState } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import { hasShareSheet } from "@/lib/share-sheet.ts";

export function CompartirEvento({ slug, name }: { slug: string; name: string }) {
  const t = useT();
  const path = `/e/${encodeURIComponent(slug)}`;
  const [origin, setOrigin] = useState("");
  const [isPhone, setPhone] = useState(false);
  useEffect(() => {
    setOrigin(location.origin);
    setPhone(hasShareSheet());
  }, []);
  const url = `${origin}${path}`;
  return (
    <>
      {isPhone ? (
        // Arrepentirse de compartir también llega como un error: no hay nada que decir.
        <button type="button" className="publish-go" onClick={() => void navigator.share({ title: name, url }).catch(() => {})}>
          {t("kit.publicando.compartir")}
        </button>
      ) : (
        <BotonCopiar className="publish-go" texto={url} etiqueta={t("panel.compartir.copiar")} listo={t("panel.puestos.copiado")} chico={false} variante="primario" />
      )}
      {/* Entero: si no entra en un renglón, en el segundo va lo que eligió quien organiza. */}
      <p className="publish-url" data-dato>
        <span>{origin.replace(/^https?:\/\//, "")}</span>
        <span>{path}</span>
      </p>
    </>
  );
}
