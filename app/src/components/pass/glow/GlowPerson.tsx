// La persona, parada adelante de la isla en la credencial encendida: su figura en grande (Hero.tsx) con el acabado que tiene puesto, y atrás
// su resplandor. Es el mismo contorno, engordado de a pasos: un filo claro y después una luz que se apaga. No usa hooks.
import type { CSSProperties } from "react";
import { PAPER } from "@/components/scene/person/Figure.tsx";
import { Hero, heroScale, heroShape, type HeroFinish } from "@/components/scene/person/Hero.tsx";
import "@/components/scene/person/hero/hero.css";
import { lookOf } from "@/components/scene/person/look.ts";

/** Lo oscuro de atrás, de afuera hacia adentro: cuánto sale del contorno y qué tan lleno va. Cae un poco: es la isla la que hay que apagar, no el
    pie del número. */
const DUSK = [[32, 0.14], [26, 0.2], [20, 0.24], [14, 0.26]] as const;
const FALLS = 20;
/** La luz: el primero es el filo que la separa entera, y los demás se apagan. */
const SOFT = [[3.4, 1], [7, 0.42], [11, 0.24], [16, 0.13], [22, 0.07]] as const;
/** Los de más cerca se mueven con la ropa: si no, al volar se sale de su propio filo. */
const FOLLOW = 3;

export function GlowPerson({ seed, code, finish }: { seed: string; code?: string | null; finish: HeroFinish }) {
  const look = lookOf(seed, code);
  const [cloth, ...body] = heroShape(look);
  const [still, whole] = [body.join(""), [cloth, ...body].join("")];
  const line = (reach: number) => ({ strokeWidth: reach * 2, strokeLinejoin: "round", strokeLinecap: "round" }) as const;
  return (
    <svg className="hero" data-finish={finish} viewBox={`0 ${-PAPER.above} ${PAPER.width} ${PAPER.height}`} preserveAspectRatio="xMidYMax meet" aria-hidden>
      <g transform={`translate(120 ${PAPER.feet}) scale(${heroScale(look)}) translate(-120 ${-PAPER.feet})`}>
        {DUSK.map(([reach, full]) => <path key={reach} className="hero-dusk" d={whole} opacity={full} transform={`translate(0 ${FALLS})`} {...line(reach)} />)}
        <ellipse className="hero-shadow" cx="120" cy="325" rx="86" ry="11" />
        {SOFT.map(([reach, full], i) => (
          <g key={reach} className="hero-band" data-band={i} opacity={full} {...line(reach)} style={{ "--band": `var(--glow-${Math.min(i + 1, 2)})`, "--band-order": i } as CSSProperties}>
            {i < FOLLOW ? <><path className="hero-wind" d={cloth} /><path d={still} /></> : <path d={whole} />}
          </g>
        )).reverse()}
        <Hero look={look} finish={finish} />
      </g>
    </svg>
  );
}
