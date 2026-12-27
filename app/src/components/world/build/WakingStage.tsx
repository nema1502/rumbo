// Lo que se ve de una isla mientras la página despierta: su cielo. Sin JavaScript no despierta nunca, y ahí va el
// formulario de siempre, que tiene lo mismo.
import { FlatSky } from "@/world/FlatMap.tsx";
import type { WorldLook } from "@/world/types.ts";
import { lightAt, panelLight } from "@/world/World.tsx";
import "./build.css";

interface WakingStageProps {
  plan: { look: WorldLook; hour: number };
  formHref: string;
}

export function WakingStage({ plan: { look, hour }, formHref }: WakingStageProps) {
  const light = panelLight(look.theme, hour);
  return (
    <div className="build" aria-busy="true" data-light={light} data-page-light={light}>
      <noscript>
        <meta httpEquiv="refresh" content={`0;url=${formHref}`} />
      </noscript>
      <div className="world">
        <FlatSky look={look} light={lightAt(hour, "build")} />
      </div>
    </div>
  );
}
