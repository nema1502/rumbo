// El certificado de quien entró, para verlo, guardarlo en PDF o imprimirlo desde su credencial. Es la misma hoja que arma
// pnpm certificados (informes/certificado.tex) y dice lo mismo: tests/certificados.test.mjs compara los textos.
import type { CSSProperties } from "react";
import { LogoRumbo } from "@/components/marca/LogoRumbo.tsx";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import type { T } from "@/i18n/index.ts";
import { drawQr } from "@/lib/qr-svg.ts";
import { formatEventWhere } from "@/server/evento/fecha.ts";
import type { AttendanceVerification } from "@/server/verificacion.ts";
import "./certificado.css";

interface CertificadoProps {
  entry: Extract<AttendanceVerification, { found: true }>;
  /** El día que entró, como se escribe en una frase. */
  day: string;
  /** El enlace que comprueba esta entrada: es el que lleva el QR. */
  url: string;
  t: T;
}

/** Cuánto se achica un texto largo para que entre, con los mismos escalones que el PDF. */
const shrink = (text: string, steps: ReadonlyArray<[letters: number, scale: number]>): number => steps.find(([letters]) => [...text].length <= letters)![1];

export function Certificado({ entry: { event, name, role }, day, url, t }: CertificadoProps) {
  const qr = drawQr(url, "Byte");
  const sizes = {
    "--name": shrink(name, [[22, 1], [32, 0.83], [44, 0.67], [Infinity, 0.54]]),
    "--event": shrink(event.name, [[40, 1], [70, 0.83], [Infinity, 0.67]]),
  } as CSSProperties;
  return (
    <section className="certificado-pagina">
      {/* La hoja es clara siempre, también con el tema de noche. */}
      <article className="certificado" data-light="day" style={sizes}>
        <LogoRumbo className="certificado-aro" size={264} />
        <p className="certificado-marca">
          <LogoRumbo size={48} />
          Rumbo
        </p>
        <div className="certificado-texto">
          <p className="certificado-sobre">{t("verificacion.certificado.sobre")}</p>
          <p>{t("verificacion.certificado.certifica", { comunidad: event.organizerName })}</p>
          <h1>{name}</h1>
          <p>{t(`verificacion.certificado.rol.${role}`)}</p>
          <h2>{event.name}</h2>
          <p>{t("verificacion.certificado.cuando", { dia: day, lugar: formatEventWhere(event) })}</p>
        </div>
        <a className="certificado-prueba" href={url}>
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" aria-hidden="true">
            <path d={qr.path} />
          </svg>
          <span>
            <strong>{t("verificacion.certificado.verificar")}</strong>
            <span>{url.replace(/^https?:\/\//, "")}</span>
            <small>{t("verificacion.certificado.verificar.texto")}</small>
          </span>
        </a>
      </article>
      <BotonImprimir grande>{t("informe.imprimir")}</BotonImprimir>
    </section>
  );
}
