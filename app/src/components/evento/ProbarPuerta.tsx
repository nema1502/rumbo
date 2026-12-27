// Los pasos para probar el evento de muestra: inscribirse, pasar por la puerta y ver cómo paga el auspicio. Solo sale en ese
// evento, el único con el código de su puerta a la vista (server/presencia/muestra.ts).
import { Tarjeta } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import type { SampleDoor } from "@/server/presencia/muestra.ts";

/** `inscripta`: se muestra en la credencial, con la inscripción ya hecha. */
export function ProbarPuerta({ door, t, inscripta = false }: { door: SampleDoor; t: T; inscripta?: boolean }) {
  return (
    <Tarjeta className="probar-puerta">
      <h2>{t("pozo.muestra.titulo")}</h2>
      <ol>
        <li>{inscripta ? t("pozo.muestra.copia", { copiar: t("evento.credencial.copiarCodigo") }) : t("pozo.muestra.inscribite")}</li>
        <li>
          {inscripta ? t("pozo.muestra.pega", { escribir: t("escaner.escribir"), verificar: t("escaner.verificar") }) : t("pozo.muestra.lee")}
          <a className="boton boton-secundario boton-chico" href={`/scan#${door.code}`} target="_blank" rel="noopener">
            {t("pozo.muestra.abrir")}
          </a>
          <span className="chico apagado">
            {t("pozo.muestra.codigo")} <strong>{door.code}</strong>
          </span>
        </li>
        <li>
          {t("pozo.muestra.mira")}
          <a className="boton boton-secundario boton-chico" href={door.path} target="_blank" rel="noopener">
            {t("pozo.muestra.ver")}
          </a>
        </li>
      </ol>
    </Tarjeta>
  );
}
