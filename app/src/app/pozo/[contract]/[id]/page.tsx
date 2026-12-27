// Un pozo de auspicio, público y de solo lectura: /pozo/<contrato>/<id>. Los números salen de la red en el momento
// (src/server/pozo.ts), y dice quién cuenta a la gente, porque de eso depende cuánto se le puede creer. Contesta 404
// si no existe, si el código de ese contrato no es el del pozo o si la app corre en la edición de Solana. Si lo abrió este
// servidor, dice además de qué evento es y enlaza el último pago.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import "../../pozo.css";
import { VolverACredencial } from "@/components/evento/VolverACredencial.tsx";
import { Refrescar } from "@/components/Refrescar.tsx";
import { Aviso, BotonEnlace, Chip, Pantalla, Tarjeta } from "@/components/ui.tsx";
import { formatAmount, formatDate } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { describeForLog } from "@/server/log.ts";
import { SCRIPTED_POOL_ID, readPool } from "@/server/pozo.ts";
import { resumeCounting } from "@/server/presencia/despues.ts";
import { isOwnPoolContract, ownPool } from "@/server/presencia/tablas.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
// La página contesta enseguida. Lo que puede quedar después es retomar una cuenta o un pago que se cortó.
export const maxDuration = 300;
const REFRESH_MS = 12_000;
/** En el evento de muestra, mientras se está pagando: es lo que se vino a ver. */
const PAYING_MS = 4_000;

type Params = Promise<{ contract: string; id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("pozo.titulo") };
}

/** Con la zona horaria escrita: quien auspicia puede estar en otro país. */
const CLOSING_TIME: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" };

/** Los dos contratos están solo en la red de prueba. */
const explorer = (kind: "contract" | "account" | "tx", id: string) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;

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

  // Lo que se sabe por haberlo abierto acá: de qué contrato es, y de quién es de verdad la cuenta que auspicia.
  const [known, own] = await Promise.all([pool.published || isOwnPoolContract(contract), ownPool(pool.gate, pool.sponsor)]);
  if (own) await resumeCounting(own.eventId, pool);
  const event = own && (await getRepo().getEventById(own.eventId));
  /** El evento de muestra, si es el de este pozo: la página es un paso de su guía. */
  const sample = own?.autoAuthorize ? event : null;
  const amount = (value: number) => formatAmount(lang, value);
  const state = pool.closed ? "cerrado" : Date.parse(pool.closesAt) < Date.now() ? "vencido" : "abierto";
  const full = state === "abierto" && pool.people >= pool.maxPeople;
  const paid: Array<[string, number]> = [["pozo.pagado", pool.released], ...(pool.pending > 0 ? [["pozo.pendiente", pool.pending] as [string, number]] : [])];
  const deposit: [string, number] = ["pozo.deposito", pool.deposited];
  // En el de muestra, lo que se acaba de pagar va primero: es lo que se vino a ver.
  const money: Array<[string, number]> = [...(sample ? [...paid, deposit] : [deposit, ...paid]), [pool.closed ? "pozo.volvio" : "pozo.vuelve", pool.refund]];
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
        sample ? (
          <VolverACredencial eventId={sample.id}>
            <BotonEnlace href={`/e/${encodeURIComponent(sample.slug)}`} grande>
              {t("muestra.probalo")}
            </BotonEnlace>
          </VolverACredencial>
        ) : (
          <a className="boton boton-primario boton-grande" href={explorer("contract", pool.contract)} target="_blank" rel="noopener noreferrer">
            {t("pozo.ver")}
          </a>
        )
      }
    >
      {state === "abierto" && <Refrescar cadaMs={sample && pool.pending > 0 ? PAYING_MS : REFRESH_MS} />}
      {event && !isListOnly(event) && (
        <p>
          {t("pozo.evento")}{" "}
          <Link className="enlace" href={`/e/${encodeURIComponent(event.slug)}`}>
            {event.name}
          </Link>
        </p>
      )}
      {pool.published && id === SCRIPTED_POOL_ID && <Aviso>{t("pozo.guion")}</Aviso>}
      {sample && <Aviso>{t("pozo.deMuestra")}</Aviso>}
      {!known && <Aviso>{t("pozo.otroContrato")}</Aviso>}
      {!pool.circle && <Aviso>{t("pozo.otraMoneda")}</Aviso>}
      <Tarjeta className={sample ? "pozo-vivo" : undefined}>
        <div className="pozo-gente">
          <Chip estado={pool.closed || full ? "listo" : "pendiente"}>{t(`pozo.estado.${full ? "completo" : state}`)}</Chip>
          <span className="secundario">{t("pozo.gente.titulo")}</span>
          <strong key={pool.people}>{t("pozo.gente", { n: pool.people, maximo: pool.maxPeople })}</strong>
        </div>
        <dl className="pozo-montos">
          {money.map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd key={value}>{t("pozo.monto", { n: amount(value) })}</dd>
            </div>
          ))}
        </dl>
        {own && pool.pending > 0 && !pool.closed && <p className="chico">{t("pozo.pagando")}</p>}
        {own?.paidTx && (
          <a className="enlace" href={explorer("tx", own.paidTx)} target="_blank" rel="noopener noreferrer">
            {t("pozo.ultimoPago")}
          </a>
        )}
        {sample && (
          <a className="enlace" href={explorer("contract", pool.contract)} target="_blank" rel="noopener noreferrer">
            {t("pozo.ver")}
          </a>
        )}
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
