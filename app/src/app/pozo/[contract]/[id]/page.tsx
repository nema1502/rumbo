// Un pozo de auspicio, público y de solo lectura: /pozo/<contrato>/<id>. Los números salen de la red en el momento
// (src/server/pozo.ts), y dice quién cuenta a la gente, porque de eso depende cuánto se le puede creer. Contesta 404
// si no existe, si el código de ese contrato no es el del pozo o si la app corre en la edición de Solana.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../pozo.css";
import { Aviso, Chip, Pantalla, Tarjeta } from "@/components/ui.tsx";
import { formatAmount, formatDate } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { describeForLog } from "@/server/log.ts";
import { readPool } from "@/server/pozo.ts";
import { isOwnPoolContract, ownPool } from "@/server/presencia/tablas.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ contract: string; id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("pozo.titulo") };
}

/** Con la zona horaria escrita: quien financia puede estar en otro país. */
const CLOSING_TIME: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" };

/** Los dos contratos están solo en la red de prueba. */
const explorer = (kind: "contract" | "account", id: string) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;

export default async function PoolPage({ params }: { params: Params }) {
  const { contract, id } = await params;
  const lang = await getLang();
  const t = await getT();
  const pool = await readPool(contract, id).catch((error: unknown) => {
    console.warn(`[pozo] No se pudo leer el pozo ${contract}/${id}: ${describeForLog(error)}`);
    return "offline" as const;
  });
  if (pool === null) notFound();
  if (pool === "offline") return <Pantalla titulo={t("pozo.sinConexion.titulo")} bajada={t("pozo.sinConexion.texto")} />;

  // Lo que se sabe por haberlo abierto acá: de qué contrato es, y de quién es de verdad la cuenta que financia.
  const [known, own] = await Promise.all([pool.published || isOwnPoolContract(contract), ownPool(pool.gate, pool.sponsor)]);
  const amount = (value: number) => formatAmount(lang, value);
  const state = pool.closed ? "cerrado" : Date.parse(pool.closesAt) < Date.now() ? "vencido" : "abierto";
  const money: Array<[string, number]> = [
    ["pozo.deposito", pool.deposited],
    ["pozo.pagado", pool.released],
    ...(pool.pending > 0 ? [["pozo.pendiente", pool.pending] as [string, number]] : []),
    [pool.closed ? "pozo.volvio" : "pozo.vuelve", pool.refund],
  ];
  const parts: Array<[string, string]> = [
    ["pozo.parte.puerta", explorer("contract", pool.gate)],
    ["pozo.parte.sponsor", explorer("account", pool.sponsor)],
    ["pozo.parte.organizer", explorer("account", pool.organizer)],
    ["pozo.parte.moneda", explorer("contract", pool.asset)],
  ];

  return (
    <Pantalla
      titulo={t("pozo.titulo")}
      bajada={t("pozo.bajada", { monto: amount(pool.perPerson), moneda: t(pool.circle ? "pozo.moneda.circle" : "pozo.moneda.otra"), maximo: pool.maxPeople })}
      accion={
        <a className="boton boton-primario boton-grande" href={explorer("contract", pool.contract)} target="_blank" rel="noopener noreferrer">
          {t("pozo.ver")}
        </a>
      }
    >
      {!known && <Aviso>{t("pozo.otroContrato")}</Aviso>}
      {!pool.circle && <Aviso>{t("pozo.otraMoneda")}</Aviso>}
      <Tarjeta>
        <div className="pozo-gente">
          <Chip estado={pool.closed ? "listo" : "pendiente"}>{t(`pozo.estado.${state}`)}</Chip>
          <span className="secundario">{t("pozo.gente.titulo")}</span>
          <strong>{t("pozo.gente", { n: pool.people, maximo: pool.maxPeople })}</strong>
        </div>
        <dl className="pozo-montos">
          {money.map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{amount(value)}</dd>
            </div>
          ))}
        </dl>
        {pool.advance > 0 && <p className="chico">{t("pozo.anticipo", { monto: amount(pool.advance) })}</p>}
      </Tarjeta>
      <Tarjeta className="pozo-dato">
        <h2>{t("pozo.cuenta.titulo")}</h2>
        <p>{t(own ? (own.autoAuthorize ? "pozo.cuenta.muestra" : "pozo.cuenta.prueba") : `pozo.cuenta.${pool.countedBy}`)}</p>
        <h2>{t("pozo.cierre.titulo")}</h2>
        <p>{t(`pozo.cierre.${state}`, { fecha: formatDate(lang, pool.closesAt, undefined, CLOSING_TIME) })}</p>
      </Tarjeta>
      <details className="pozo-mas">
        <summary>{t("pozo.partes")}</summary>
        <ul>
          {parts.map(([label, href]) => (
            <li key={label}>
              <a className="enlace" href={href} target="_blank" rel="noopener noreferrer">
                {t(label)}
              </a>
            </li>
          ))}
        </ul>
      </details>
      <details className="pozo-mas">
        <summary>{t("pozo.como")}</summary>
        <p className="apagado chico">{t("pozo.como.texto")}</p>
      </details>
      <p className="apagado chico">{t("pozo.limite")}</p>
    </Pantalla>
  );
}
