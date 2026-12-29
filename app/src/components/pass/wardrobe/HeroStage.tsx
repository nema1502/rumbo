// La persona en grande, de noche y con su luz: la figura de la credencial encendida, parada en un disco de laca, delante de la rosa de la
// brújula. Atrás tiene su credencial hecha un disco, con el acabado puesto: el eclipse de la negra, el dial del color del evento o el nácar
// de la de cromo. Es la escena del ropero, y la de su perfil. Los colores los pone quien la usa, con la clase hero-light y heroLight(). No usa
// hooks.
import type { CSSProperties, ReactNode, RefObject } from "react";
import { eventColors } from "@/components/scene/event-colors.ts";
import type { WorldLook } from "@/world/types.ts";
import { dressOf, type FinishId } from "../glow/finish.ts";
import { GlowPerson } from "../glow/GlowPerson.tsx";
import "./hero-stage.css";

/** Los colores de esa hora y de ese evento, para la escena y lo que la rodea. Va en el estilo de lo que lleva la clase hero-light. */
export function heroLight(look: WorldLook, hour: number, finish: FinishId): CSSProperties {
  const { sky } = dressOf(finish, hour, look.accent);
  return { ...eventColors(look), ...Object.fromEntries(sky.map((shade, i) => [`--sky-${i}`, shade])) } as CSSProperties;
}

interface HeroStageProps {
  name: string;
  /** El personaje que armó. Sin él, el de su nombre. */
  code?: string | null;
  finish: FinishId;
  className?: string;
  /** La figura, y el aro de luz que sale de ella: los mueve el ropero con cada toque. */
  figure?: RefObject<HTMLDivElement | null>;
  pulse?: RefObject<HTMLElement | null>;
  /** Lo que va alrededor. */
  children?: ReactNode;
}

export function HeroStage({ name, code, finish, className = "", figure, pulse, children }: HeroStageProps) {
  return (
    <div className={`hero-stage ${className}`}>
      <i className="hero-halo" />
      <svg className="hero-sun" viewBox="-200 -200 400 400" aria-hidden="true">
        <Rose finish={finish} />
      </svg>
      <i ref={pulse} className="hero-pulse" />
      <Floor />
      <div ref={figure} className="hero-who" tabIndex={figure && -1}>
        <GlowPerson seed={name} code={code} finish={finish} />
      </div>
      {children}
    </div>
  );
}

// ---------- La rosa ----------

const POINTS = 32;
const BASE = 136;
/** Hasta dónde llega cada punta: las de los rumbos, más lejos. La del sur no va: saldría por debajo de los pies. */
const tallOf = (point: number): number => (point === POINTS / 2 ? BASE : point % 8 === 0 ? 196 : point % 4 === 0 ? 180 : point % 2 === 0 ? 164 : 152);

const at = (turn: number, far: number): string => `${(Math.sin(turn) * far).toFixed(1)} ${(-Math.cos(turn) * far).toFixed(1)}`;
/** Todas las caras que miran para el mismo lado, en un solo trazo. */
const facets = (side: 1 | -1): string =>
  Array.from({ length: POINTS }, (_, i) => {
    const turn = (i / POINTS) * 2 * Math.PI;
    return `M${at(turn, tallOf(i))}L${at(turn + (side * Math.PI) / POINTS, BASE)}L${at(turn, BASE)}Z`;
  }).join("");
const [LIT, DIM] = [facets(-1), facets(1)];

/** Con el centro en 0, 0. La usa también la imagen que sale al compartir su perfil (perfil/share-picture.tsx). */
export const Rose = ({ finish }: { finish: FinishId }) => (
  <>
    <path d={LIT} fill="var(--ray)" />
    <path d={DIM} fill="var(--ray-dim)" />
    <circle r={BASE + 1} fill="var(--wall)" stroke="var(--ray)" strokeWidth="3" />
    <circle r={BASE - 8} fill="none" stroke="var(--ray)" strokeWidth="6" strokeDasharray="1.6 9.57" opacity=".7" />
    <g key={finish} className="hero-disc">
      <Disc finish={finish} />
    </g>
  </>
);

// ---------- El disco ----------

const DISC = 121;
const PEARL = ["#e8b9d6", "#efe3bd", "#bfe9d6", "#b9d0f5", "#cfbff0", "#f6d3e4"] as const;

function Disc({ finish }: { finish: FinishId }) {
  if (finish === "black") return <circle r={DISC} fill="#020203" stroke="var(--edge)" strokeWidth="3" />;
  const paint = `hero-disc-${finish}`;
  if (finish === "color") {
    return (
      <>
        <radialGradient id={paint}>
          <stop offset=".16" stopColor="var(--event-light)" />
          <stop offset=".62" stopColor="var(--event)" />
          <stop offset="1" stopColor="var(--event-dark)" />
        </radialGradient>
        <circle r={DISC} fill={`url(#${paint})`} stroke="var(--event-light)" strokeWidth="4" />
        {[38, 66, 94].map((radius) => <circle key={radius} r={radius} fill="none" stroke="var(--event-light)" strokeWidth="1.4" opacity=".55" />)}
      </>
    );
  }
  return (
    <>
      <linearGradient id={paint} x1="0" y1="0" x2="1" y2="1">
        {PEARL.map((tone, i) => <stop key={tone} offset={i / (PEARL.length - 1)} stopColor={tone} />)}
      </linearGradient>
      <radialGradient id={`${paint}-shade`}>
        <stop offset=".3" stopColor="#3c4c82" stopOpacity="0" />
        <stop offset="1" stopColor="#3c4c82" stopOpacity=".55" />
      </radialGradient>
      <circle r={DISC} fill={`url(#${paint})`} />
      <circle r={DISC} fill={`url(#${paint}-shade)`} stroke="#ffffff" strokeWidth="4" />
    </>
  );
}

/** Dónde está parada: un disco de laca con sus luces prendidas en el borde. */
const Floor = () => (
  <svg className="hero-floor" viewBox="-160 -44 320 88" aria-hidden="true">
    <ellipse cy="6" rx="150" ry="34" fill="var(--ray-dim)" />
    <ellipse rx="150" ry="34" fill="#08070b" stroke="var(--ray)" strokeWidth="2.4" />
    <ellipse rx="138" ry="29" fill="none" stroke="var(--edge)" strokeWidth="4.4" strokeLinecap="round" strokeDasharray="0 19.6" />
  </svg>
);
