// La página de un auspicio que paga por persona, en una imagen: cuánta gente se contó, cada una parada en su moneda, y la plata
// partida en dos, lo que se pagó y lo que vuelve. Lo que cuesta creer se comprueba más abajo (PoolCheck.tsx). Sin hooks.
import type { ReactNode } from "react";
import { Big } from "@/components/scene/Big.tsx";
import { PAPER } from "@/components/scene/person/Figure.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { formatAmount, type Lang, type T } from "@/i18n/index.ts";
import type { PoolView } from "@/server/pozo.ts";
import type { WorldLook } from "@/world/types.ts";
import { Ground } from "./Ground.tsx";
import type { KeyHolder } from "./key-holder.ts";
import { Money } from "./Money.tsx";
import { PaidCrowd } from "./PaidCrowd.tsx";
import { drawnCrowd, type PoolCrowd, type PoolState } from "./pool-view.ts";
import { Truth } from "./Truth.tsx";
import "./sponsor-scene.css";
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
  /** Quién tiene la llave. Si es quien auspicia, y nadie más, se dice de entrada. */
  holder: KeyHolder;
  warnings: readonly Warning[];
  /** En un auspicio del juego de /auspiciar, a quiénes se leyó: se ve a esa misma gente. */
  played?: readonly string[] | null;
  /** El botón para volver, si se llegó desde la credencial. Sin él, el botón es el de comprobarlo. */
  back?: ReactNode;
  /** La puerta al juego de /auspiciar, si este servidor lo ofrece. */
  door?: ReactNode;
}

export function PoolScene({ t, lang, look, event, pool, state, crowd, holder, warnings, played, back, door }: PoolSceneProps) {
  const drawn = drawnCrowd(pool);
  const check = (
    <a className="boton boton-primario" href="#comprobar">
      {t("pozo.comprobalo")}
    </a>
  );
  return (
    <Scene tone="day" look={look} className="sponsor-scene pool" action={back ?? check}>
      <SceneBar event={event} aside={t(`pozo.estado.${state}`)} />
      <h1 className="oculto-visual">{t("pozo.titulo")}</h1>
      {/* La página se actualiza sola: a quien no la ve, le avisa que cambió la cuenta. */}
      <div className="pool-count" aria-live="polite" aria-atomic="true">
        <Big value={pool.people} label={t(pool.people === 1 ? "pozo.contada" : "pozo.contadas")} />
      </div>
      <div className="sponsor-floor">
        <Ground />
        <PaidCrowd crowd={drawn} amount={formatAmount(lang, pool.perPerson)} isClosed={pool.closed} {...(played && played.length >= drawn.people && { seeds: played })} />
        <Money t={t} lang={lang} pool={pool} />
      </div>
      {warnings.map(({ id, text, why }) => (
        <details key={id} className="pool-warning">
          <summary>{text}</summary>
          <p>{why}</p>
        </details>
      ))}
      <Truth check={back ? t("pozo.comprobalo") : undefined} door={door}>
        {t(`pozo.verdad.${crowd === "event" && holder === "phone" ? "phone" : crowd}`)}
        {drawn.each > 1 && <Each people={drawn.each} label={t("pozo.figura", { n: drawn.each })} />}
      </Truth>
    </Scene>
  );
}

/** Con mucha gente, cada figura vale por varias personas. Se dice con la misma figura de la foto. */
function Each({ people, label }: { people: number; label: string }) {
  return (
    <span className="pool-each" role="img" aria-label={label} title={label}>
      <svg viewBox={`0 0 ${PAPER.width} ${PAPER.height}`} aria-hidden="true">
        <use href="#cast-0" />
      </svg>
      = {people}
    </span>
  );
}
