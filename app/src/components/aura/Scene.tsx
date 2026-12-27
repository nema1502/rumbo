// Una pantalla es una escena: el mundo del evento de borde a borde, con su luz, lo que pasa en el medio y un solo botón donde llega
// el pulgar. Arriba va <SceneBar>, y lo que se mira al deslizar, después de la escena, en <SceneMore>.
// No usa hooks: se arma igual en el servidor y en el navegador.
import type { CSSProperties, ReactNode } from "react";
import { FlatSky } from "@/world/FlatMap.tsx";
import type { WorldLook } from "@/world/types.ts";
import { BrowserTint } from "./BrowserTint.tsx";
import { eventColors, skyColors } from "./event-colors.ts";
import { SceneBar } from "./SceneBar.tsx";
import "./scene.css";

/**
 * La luz de la escena. "night" (duerme), "dawn" (acaba de amanecer) y "accent" (el color del evento, a pleno) son siempre la misma.
 * "day" sigue al tema de la página: si la persona eligió la noche, es de noche.
 */
export type SceneTone = "night" | "dawn" | "day" | "accent";

interface SceneProps {
  tone: SceneTone;
  look: WorldLook;
  /** La isla (<FlatMap>), al pie de la escena. Toma sola la luz: no hace falta pasarle `light`. */
  isle?: ReactNode;
  /** El botón. Uno, de una a tres palabras. */
  action?: ReactNode;
  /** Para una escena sin nombre de evento arriba: la marca y el menú solos. Con <SceneBar> adentro no hace falta. */
  menu?: boolean;
  /** El color de arriba, si la escena dibuja su propio cielo: el navegador pinta su barra con él. */
  sky?: string;
  /** Lo que lee el lector de pantalla al entrar, si la escena no tiene un título a la vista. */
  label?: string;
  className?: string;
  children?: ReactNode;
}

/** Con qué tinta se escribe: la del día, la de la noche, o la que diga el tema. En órbita el cielo siempre es oscuro. */
function inkFor(tone: SceneTone, { theme }: WorldLook): "day" | "night" | undefined {
  if (tone === "night" || (tone === "day" && theme === "orbit")) return "night";
  return tone === "day" ? undefined : "day";
}

export function Scene({ tone, look, isle, action, menu = false, sky, label, className = "", children }: SceneProps) {
  // El cielo que amanece y el del color del evento son aros de luz, y los dibuja la hoja de estilos.
  const hasRings = tone === "dawn" || tone === "accent";
  return (
    <section className={`scene ${className}`} data-tone={tone} data-light={inkFor(tone, look)} style={eventColors(look) as CSSProperties} aria-label={label}>
      <BrowserTint {...(sky ? { day: sky, night: sky } : skyColors(tone, look))} />
      {hasRings ? <i className="scene-rings" /> : <FlatSky look={look} />}
      {isle && <div className="scene-isle">{isle}</div>}
      {menu && <SceneBar />}
      <div className="scene-stage">{children}</div>
      {action && <div className="scene-action">{action}</div>}
    </section>
  );
}

/** Lo que sigue al deslizar: una hoja que asoma al pie de la escena. En dibujos y pocas palabras. */
export function SceneMore({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`scene-more ${className}`}>
      <div className="scene-more-inside">{children}</div>
    </div>
  );
}
