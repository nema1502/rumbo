// La hoja de la credencial, lo que aparece al deslizar: el mismo lugar que la escena, de noche. Arriba, lo que le toca a la persona, en
// dibujos grandes; después, lo que el evento tenga; y al pie, llevársela y comprobarla. No usa hooks.
import type { CSSProperties, ReactNode } from "react";
import { eventColors } from "@/components/scene/event-colors.ts";
import type { WorldLook } from "@/world/types.ts";
import "./sheet.css";

export function PassSheet({ look, children }: { look: WorldLook; children: ReactNode }) {
  return (
    <div className="scene-more pass-sheet" data-light="night" style={eventColors(look) as CSSProperties}>
      <div className="scene-more-inside">{children}</div>
    </div>
  );
}
