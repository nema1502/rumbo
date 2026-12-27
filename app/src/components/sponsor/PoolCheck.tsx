// "Comprobalo vos": cómo contar a la gente de un auspicio sin pasar por Rumbo, qué prueba y qué no, y cada pieza en el registro
// público. Es lo que sigue al deslizar la página de un auspicio. Sin hooks.
import Link from "next/link";
import { SceneMore } from "@/components/aura/Scene.tsx";
import { formatAmount, formatDate, type Lang, type T } from "@/i18n/index.ts";
import type { PoolView } from "@/server/pozo.ts";
import { Coded, Command, OutLink, Proofs } from "./check-parts.tsx";
import { isMadeUp, type PoolCrowd, type PoolState, type WhoCounted } from "./pool-view.ts";

/** Los contratos de puerta y de pozo están solo en la red de prueba. */
const explorer = (kind: "contract" | "account" | "tx", id: string) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
/** Pregunta cuánta gente contó la puerta, con la terminal de Stellar. No manda nada: cualquiera lo puede correr. */
const askStellar = ({ gate, sponsor, station }: PoolView) =>
  `stellar contract invoke --network testnet --send no --id ${gate} --source-account ${sponsor} -- station --id ${station}`;
/** Con la zona horaria escrita: quien auspicia puede estar en otro país. */
const CLOSING_TIME: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" };

export const closingTime = (lang: Lang, { closesAt }: Pick<PoolView, "closesAt">): string => formatDate(lang, closesAt, undefined, CLOSING_TIME);

interface PoolCheckProps {
  t: T;
  lang: Lang;
  pool: PoolView;
  state: PoolState;
  crowd: PoolCrowd;
  counted: WhoCounted;
  /** La transacción del último pago, si la mandó este servidor. */
  paidTx: string | null;
  /** La página del evento, si está a la vista de cualquiera. */
  eventPath: string | undefined;
}

export function PoolCheck({ t, lang, pool, state, crowd, counted, paidTx, eventPath }: PoolCheckProps) {
  const amount = (value: number) => formatAmount(lang, value);
  // Que quien auspicia cuente con sus celulares es lo que hace fuerte a la cuenta. Con cualquier otra persona contando, es su límite.
  const isSponsorCounting = counted === "sponsor";
  const proves = ["pozo.prueba.firmas", ...(isSponsorCounting ? ["pozo.cuenta.sponsor"] : []), "pozo.prueba.plata", "pozo.prueba.nombres"];
  const provesNot = [
    ...(isMadeUp(crowd) ? ["pozo.cuenta.scripted"] : []),
    ...(isSponsorCounting ? [] : [`pozo.cuenta.${counted}`]),
    "pozo.noPrueba.celulares",
  ];
  const pieces: Array<[string, string]> = [
    ["pozo.parte.auspicio", explorer("contract", pool.contract)],
    ...(paidTx ? [["pozo.parte.pago", explorer("tx", paidTx)] as [string, string]] : []),
    ["pozo.parte.puerta", explorer("contract", pool.gate)],
    ["pozo.parte.sponsor", explorer("account", pool.sponsor)],
    ["pozo.parte.organizer", explorer("account", pool.organizer)],
    ["pozo.parte.moneda", explorer("contract", pool.asset)],
  ];
  return (
    <SceneMore className="check">
      <h2 id="comprobar">{t("pozo.comprobalo")}</h2>

      <Proofs title={t("pozo.prueba.titulo")} items={proves.map((key) => t(key))} areTrue />
      <Proofs title={t("pozo.noPrueba.titulo")} items={provesNot.map((key) => t(key))} />

      <section>
        <h3>{t("pozo.trato.titulo")}</h3>
        <dl className="check-deal">
          <Term label={t("pozo.trato.porPersona")} value={amount(pool.perPerson)} />
          <Term label={t("pozo.trato.maximo")} value={amount(pool.maxPeople)} />
          <Term label={t("pozo.trato.deposito")} value={amount(pool.deposited)} />
          {pool.advance > 0 && <Term label={t("pozo.trato.anticipo")} value={amount(pool.advance)} />}
        </dl>
        <p>{t(`pozo.cierre.${state}`, { fecha: closingTime(lang, pool) })}</p>
      </section>

      {/* Lo que necesita palabras del registro va al final: quien auspicia ya encontró lo suyo, y quien desconfía sigue. */}
      <section>
        <h3>{t("pozo.contar.titulo")}</h3>
        <Coded>{pool.people > 0 ? t("pozo.contar.texto", { n: pool.people }) : t("pozo.contar.nadie")}</Coded>
        <OutLink href={`${explorer("contract", pool.gate)}?filter=events`} isBig>
          {t("pozo.contar.boton")}
        </OutLink>
        <p>{t("pozo.contar.comando")}</p>
        <Command t={t} text={askStellar(pool)} />
      </section>

      <section>
        <h3>{t("pozo.partes")}</h3>
        <ul className="check-pieces">
          {pieces.map(([label, href]) => (
            <li key={label}>
              <OutLink href={href}>{t(label)}</OutLink>
            </li>
          ))}
        </ul>
        {eventPath && (
          <Link className="check-event" href={eventPath}>
            {t("pozo.evento")}
          </Link>
        )}
      </section>
    </SceneMore>
  );
}

const Term = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);
