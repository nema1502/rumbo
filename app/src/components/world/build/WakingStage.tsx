// Lo que se ve de una isla mientras la página despierta. Lo dibuja el servidor entero, así que está aunque ningún archivo llegue: su
// cielo, la isla todavía vacía, qué se está por armar y dos salidas, que son enlaces comunes. Las salidas asoman recién si la espera se
// hace larga (build.css) y se van cuando el editor ocupa su lugar, que es cuando ya contesta.
//
// Sin JavaScript no despierta nunca, y ahí se va solo al formulario de siempre, que tiene lo mismo.
import { useT } from "@/i18n/client.tsx";
import { FlatMap, FlatSky } from "@/world/FlatMap.tsx";
import type { WorldLook } from "@/world/types.ts";
import { lightAt, skyLight } from "@/world/World.tsx";
import "./build.css";

interface WakingStageProps {
  /** Qué se está por armar: el tipo de evento o, si ya hay un borrador, cómo se llama. */
  name: string;
  plan: { look: WorldLook; hour: number };
  /** Esta misma página, para pedirla otra vez, y el formulario de siempre. */
  retryHref: string;
  formHref: string;
}

export function WakingStage({ name, plan: { look, hour }, retryHref, formHref }: WakingStageProps) {
  const t = useT();
  const day = lightAt(hour, "build");
  const light = skyLight(look.theme, hour, "build");
  return (
    <div className="build waking" data-light={light} data-page-light={light}>
      <noscript>
        <meta httpEquiv="refresh" content={`0;url=${formHref}`} />
      </noscript>
      <header>
        <h1>{t("kit.nuevo.titulo")}</h1>
        <p data-dato>{name}</p>
      </header>
      <footer>
        <p>{t("mundo.armar.unMomento")}</p>
        <nav>
          <a href={retryHref}>{t("accion.reintentar")}</a>
          <a href={formHref}>{t("mundo.armar.formulario")}</a>
        </nav>
      </footer>
      <div className="world">
        <FlatSky look={look} light={day} />
        <div className="world-frame">
          <div className="world-paper">
            <FlatMap look={look} places={[]} open={false} light={day} />
          </div>
        </div>
      </div>
    </div>
  );
}
