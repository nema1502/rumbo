// "Cómo comprobarlo", plegado: qué se puede saber de una votación, qué no, y cómo contar los votos sin Rumbo.
import type { T } from "@/i18n/index.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";

const PARTES = ["quien", "seVe", "noSeVe"];
const LIMITES = ["gente", "puerta", "enlace", "llave", "internet"];
const CEREMONIA = "https://github.com/nema1502/rumbo/blob/main/circuits/vote/CEREMONIA.md";

export function ComoComprobarlo({ ballot, t }: { ballot: BallotView; t: T }) {
  return (
    <details className="voto-como">
      <summary>{t("voto.publica.como")}</summary>
      <div className="voto-como-cuerpo">
        {PARTES.map((parte) => (
          <div key={parte}>
            <h2>{t(`voto.publica.${parte}.titulo`)}</h2>
            <p>{t(`voto.publica.${parte}.texto`)}</p>
          </div>
        ))}
        <div>
          <h2>{t("voto.publica.limites.titulo")}</h2>
          <ul>
            {LIMITES.map((limite) => (
              <li key={limite}>
                {t(`voto.publica.limites.${limite}`)}
                {limite === "llave" && (
                  <>
                    {" "}
                    <a className="enlace" href={CEREMONIA} target="_blank" rel="noopener noreferrer">
                      {t("voto.publica.limites.llaveEnlace")}
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2>{t("voto.publica.contar.titulo")}</h2>
          <ol>
            <li>{t("voto.publica.contar.1")}</li>
            <li>{t("voto.publica.contar.2")}</li>
            <li>
              {t("voto.publica.contar.3")}
              <ol start={0}>
                {ballot.options.map((o, i) => (
                  <li key={i}>{o.label}</li>
                ))}
              </ol>
            </li>
            <li>{t("voto.publica.contar.4")}</li>
          </ol>
        </div>
        <p className="voto-identificador">
          <span className="chico">{t("voto.publica.identificador")}</span>
          <code>{ballot.contractId}</code>
        </p>
        <a className="boton boton-secundario" href={ballot.explorerUrl} target="_blank" rel="noopener noreferrer">
          {t("voto.publica.registro")}
        </a>
      </div>
    </details>
  );
}
