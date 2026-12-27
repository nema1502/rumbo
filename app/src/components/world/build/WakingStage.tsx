// Lo que se ve de una isla mientras la página despierta: su cielo. Sin JavaScript no despierta nunca, y ahí va el
// formulario de siempre, que tiene lo mismo.
import { FlatSky } from "@/world/FlatMap.tsx";
import type { WorldLook } from "@/world/types.ts";
import "./build.css";

export function WakingStage({ look, formHref }: { look: WorldLook; formHref: string }) {
  return (
    <div className="build" aria-busy="true">
      <noscript>
        <meta httpEquiv="refresh" content={`0;url=${formHref}`} />
      </noscript>
      <div className="world">
        <FlatSky look={look} />
      </div>
    </div>
  );
}
