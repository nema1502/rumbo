// El stand, de frente: su cartel, el toldo, quien atiende y el mostrador. Lo que haya sobre el mostrador lo pone quien lo usa. Mide lo
// que mida su caja, así es el mismo en grande y en chico. De noche está prendido: adentro siempre hay luz.
import type { CSSProperties, ReactNode } from "react";
import { nameSize } from "@/components/scene/big-name.ts";
import { Figure, PAPER } from "@/components/scene/person/Figure.tsx";
import { lookOf } from "@/components/scene/person/look.ts";
import "@/components/scene/person/person.css";
import { defaultLook } from "@/world/templates.ts";
import type { WorldLook } from "@/world/types.ts";
import "@/world/world.css";
import "../pegatinas.css";
import "./booth.css";
import { paintOf } from "./paint.ts";

interface BoothProps {
  name: string;
  logoUrl?: string | null;
  /** Los colores del evento. Sin decirlo, los de Rumbo: la fila de stands del panel. */
  look?: Pick<WorldLook, "theme" | "accent">;
  /** Sobre el mostrador. */
  children?: ReactNode;
  /** Adelante del mostrador: qué se lleva. */
  front?: ReactNode;
  /** Acaba de vender. */
  isGlad?: boolean;
  className?: string;
}

/** El lugar del nombre en el cartel, en milésimos del ancho del stand: un renglón grande, o dos. */
const SIGN = { width: 840, height: 150, most: 94, lines: 2 };
const LOGO = 150;
/** Con menos que esto las letras van sueltas: apretadas como en un título, en chico no se leen. */
const TIGHT = 66;

function signStyle(name: string, hasLogo: boolean): CSSProperties {
  const size = nameSize(name, { ...SIGN, width: SIGN.width - (hasLogo ? LOGO : 0) });
  return size < TIGHT ? { fontSize: `${(size * 0.93) / 10}cqw`, letterSpacing: "-0.01em" } : { fontSize: `${size / 10}cqw` };
}
/** Los focos cuelgan de dos guirnaldas, de poste a poste. */
const SAG = 52;
const BULBS = [0, 170].flatMap((from) => [0.1, 0.3, 0.5, 0.7, 0.9].map((at) => ({ x: from + 170 * at, y: 4 + 2 * at * (1 - at) * SAG })));

export const Lights = () => (
  <svg className="booth-lights" viewBox="0 0 340 44" aria-hidden="true">
    <path d={`M0 4Q85 ${4 + SAG} 170 4Q255 ${4 + SAG} 340 4`} fill="none" stroke="var(--w-ink)" strokeWidth="2" />
    {BULBS.map(({ x, y }) => (
      <g key={x} transform={`translate(${x} ${y})`}>
        <circle r="11" fill="var(--w-gold)" className="booth-glow" />
        <circle r="4.6" fill="var(--w-bulb)" />
      </g>
    ))}
  </svg>
);

/** Quien atiende: del mostrador para arriba. Sale del nombre del stand, y es siempre la misma persona. */
const Keeper = ({ name, isGlad }: { name: string; isGlad: boolean }) => (
  <svg className="booth-keeper" data-pose={isGlad ? "wave" : "stand"} viewBox={`0 ${-PAPER.above} ${PAPER.width} 210`} aria-hidden="true">
    <Figure look={lookOf(name)} />
  </svg>
);

export function Booth({ name, logoUrl, look = defaultLook(null), children, front, isGlad = false, className = "" }: BoothProps) {
  return (
    <div className={`booth ${className}`} data-light="day">
      <div className="flat lit" data-world={look.theme} data-accent={look.accent} data-paint={paintOf(name)}>
        <p className="booth-sign" data-dato>
          {logoUrl && <img src={logoUrl} alt="" referrerPolicy="no-referrer" />}
          <span style={signStyle(name, Boolean(logoUrl))}>{name}</span>
        </p>
        <i className="awning" />
        <div className="booth-inside">
          <Lights />
          <Keeper name={name} isGlad={isGlad} />
        </div>
        <div className="booth-desk">{children}</div>
        <div className="booth-front">{front}</div>
      </div>
    </div>
  );
}
