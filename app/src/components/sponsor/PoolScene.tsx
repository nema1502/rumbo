// La página de un auspicio que paga por persona, en una imagen: cuánta gente se contó, cada una parada en su moneda, y la plata
// partida en dos, lo que se pagó y lo que vuelve. Lo que cuesta creer se comprueba más abajo (PoolCheck.tsx). Sin hooks.
import type { ReactNode } from "react";
import { Big } from "@/components/aura/Big.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { formatAmount, type Lang, type T } from "@/i18n/index.ts";
import type { PoolView } from "@/server/pozo.ts";
import type { WorldLook } from "@/world/types.ts";
import { Ground } from "./Ground.tsx";
import { PaidCrowd } from "./PaidCrowd.tsx";
import { drawnCrowd, type PoolCrowd, type PoolState } from "./pool-view.ts";
import "./pool.css";

/** Un aviso antes de creerle: a la vista, tres o cuatro palabras; el porqué, al tocarlo. */
export interface Warning {
  id: string;
  text: string;
  why: string;
}

interface PoolSceneProps {
  t: T;
  lang: Lang;
  look: WorldLook;
  /** El nombre del evento, si lo abrió este servidor y está a la vista de cualquiera. */
  event: string | undefined;
  pool: PoolView;
  state: PoolState;
  /** De dónde salió la gente: es lo que dice la línea de abajo. */
  crowd: PoolCrowd;
  warnings: readonly Warning[];
  /** El botón para volver, si se llegó desde la credencial. Sin él, el botón es el de comprobarlo. */
  back?: ReactNode;
}

export function PoolScene({ t, lang, look, event, pool, state, crowd, warnings, back }: PoolSceneProps) {
  const drawn = drawnCrowd(pool);
  const check = (className: string) => (
    <a className={className} href="#comprobar">
      {t("pozo.comprobalo")}
    </a>
  );
  return (
    <Scene tone="day" look={look} className="pool" action={back ?? check("boton boton-primario")}>
      <SceneBar event={event} aside={t(`pozo.estado.${state}`)} />
      <h1 className="oculto-visual">{t("pozo.titulo")}</h1>
      <Big value={pool.people} label={t(pool.people === 1 ? "pozo.contada" : "pozo.contadas")} />
      <div className="pool-floor">
        <Ground />
        <PaidCrowd crowd={drawn} amount={formatAmount(lang, pool.perPerson)} isClosed={pool.closed} />
        <Money t={t} lang={lang} pool={pool} />
      </div>
      {warnings.map(({ id, text, why }) => (
        <details key={id} className="pool-warning">
          <summary>{text}</summary>
          <p>{why}</p>
        </details>
      ))}
      <div className="pool-truth">
        <p className="scene-note">
          {t(`pozo.verdad.${crowd}`)}
          {drawn.each > 1 && ` ${t("pozo.figura", { n: drawn.each })}`}
        </p>
        {back && check("pool-check")}
      </div>
    </Scene>
  );
}

/** Lo que se pagó y lo que vuelve: cada bloque mide lo que vale. Abajo, los números, que entran aunque el bloque sea finito. */
function Money({ t, lang, pool: { released, pending, refund, closed } }: { t: T; lang: Lang; pool: PoolView }) {
  const parts = [
    { kind: "paid", label: "pozo.pago", amount: released, isShown: true },
    { kind: "paying", label: "pozo.pagando", amount: pending, isShown: pending > 0 },
    { kind: "back", label: closed ? "pozo.volvio" : "pozo.vuelve", amount: refund, isShown: refund > 0 },
  ].filter((part) => part.isShown);
  return (
    <>
      <div className="pool-bar" aria-hidden="true">
        {parts.map(({ kind, amount }) => amount > 0 && <i key={kind} data-part={kind} style={{ flexGrow: amount }} />)}
      </div>
      <dl className="pool-sums">
        {parts.map(({ kind, label, amount }) => (
          <div key={kind} data-part={kind}>
            <dt>{t(label)}</dt>
            <dd>
              <b aria-hidden="true">{formatAmount(lang, amount)}</b>
              <span className="oculto-visual">{t("pozo.monto", { n: formatAmount(lang, amount) })}</span>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
