// Una pantalla es una escena: el mundo del evento de borde a borde, con su luz, lo que pasa en el medio y un solo botón donde llega
// el pulgar. Arriba va <SceneBar>, y lo que se mira al deslizar, después de la escena, en <SceneMore>.
// No usa hooks: se arma igual en el servidor y en el navegador.
import type { CSSProperties, ReactNode } from "react";
import { ACCENTS } from "@/world/flat/palette.ts";
import { FlatSky } from "@/world/FlatMap.tsx";
import type { AccentId, WorldLook } from "@/world/types.ts";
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
  /** Lo que lee el lector de pantalla al entrar, si la escena no tiene un título a la vista. */
  label?: string;
  className?: string;
  children?: ReactNode;
}

/** Sobre estos colores se escribe con tinta, y sobre los otros con crema: es lo que se lee (docs/marca.md). */
const INK_ON: ReadonlySet<AccentId> = new Set(["orange", "yellow", "pink"]);
const [INK, CREAM, TIP] = ["#0f1c2e", "#fff7ec", "#e8541e"];

/** Los colores del evento, para todo lo que va adentro: el pleno, su sombra, su luz, y lo que se escribe encima. */
export function eventColors({ accent }: Pick<WorldLook, "accent">): CSSProperties {
  const { accent: full, accentDark, accentLight } = ACCENTS[accent];
  const [on, over, tip] = INK_ON.has(accent) ? [INK, CREAM, CREAM] : [CREAM, INK, TIP];
  return { "--event": full[0], "--event-dark": accentDark[0], "--event-light": accentLight[0], "--on-event": on, "--over-event": over, "--tip-on-event": tip } as CSSProperties;
}

/** Con qué tinta se escribe: la del día, la de la noche, o la que diga el tema. En órbita el cielo siempre es oscuro. */
function inkFor(tone: SceneTone, { theme }: WorldLook): "day" | "night" | undefined {
  if (tone === "night" || (tone === "day" && theme === "orbit")) return "night";
  return tone === "day" ? undefined : "day";
}

export function Scene({ tone, look, isle, action, menu = false, label, className = "", children }: SceneProps) {
  // El cielo que amanece y el del color del evento son aros de luz, y los dibuja la hoja de estilos.
  const hasRings = tone === "dawn" || tone === "accent";
  return (
    <section className={`scene ${className}`} data-tone={tone} data-light={inkFor(tone, look)} style={eventColors(look)} aria-label={label}>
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
