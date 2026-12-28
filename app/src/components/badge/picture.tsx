// La medalla para las imágenes que arma next/og: ahí no hay componentes adentro de un <svg>, así que va ya abierta. Atrás, el cielo de su
// hora en aros y rayos, como el de su página. Se llaman como funciones, y no como componentes.
import type { ReactNode } from "react";
import { unwrap } from "../../world/flat/island-picture.tsx";
import { FLAG } from "../../world/flat/view.ts";
import type { BadgeFace } from "./face.ts";
import { ISLE_IN_MEDAL, MEDAL, MEDAL_BOX, MedalArt, type MedalFace } from "./Medal.tsx";
import type { DeepSky } from "./sky.ts";

export function medalPicture(face: MedalFace, size: number): ReactNode {
  const { logoUrl } = face.look;
  // Una foto adentro de un dibujo que ya va adentro de la imagen no sale: el logo se apoya encima, sobre la bandera.
  const { base, mast, logo } = FLAG;
  const unit = size / (2 * MEDAL.reach);
  const { scale, y } = ISLE_IN_MEDAL;
  const at = { left: ((base.x + logo.x) * scale + MEDAL.reach) * unit, top: ((base.y - mast + logo.y) * scale + y + MEDAL.reach) * unit };
  return (
    <div style={{ display: "flex", position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={MEDAL_BOX}>
        {unwrap(<MedalArt {...face} />)}
      </svg>
      {logoUrl && <img src={logoUrl} alt="" width={logo.width * scale * unit} height={logo.height * scale * unit} style={{ position: "absolute", ...at, objectFit: "contain" }} />}
    </div>
  );
}

const BEAMS = 20;
/** Hasta dónde llega cada aro, en partes del lado más corto: los mismos que en badge.css. */
const REACH = [0.8, 0.52] as const;

interface SkyPictureProps {
  width: number;
  height: number;
  /** De dónde sale la luz, que es donde va la medalla. */
  x: number;
  y: number;
  sky: DeepSky;
}

/** El cielo de esa hora de borde a borde, en aros y rayos. */
export function badgeSkyPicture({ width, height, x, y, sky }: SkyPictureProps): ReactNode {
  const far = Math.hypot(width, height);
  const at = (turn: number) => `${Math.round(x + Math.sin(turn) * far)} ${Math.round(y - Math.cos(turn) * far)}`;
  const beams = Array.from({ length: BEAMS }, (_, i) => `M${x} ${y}L${at(((i - 0.25) / BEAMS) * 2 * Math.PI)}L${at(((i + 0.25) / BEAMS) * 2 * Math.PI)}Z`).join("");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={sky[0]} />
      {REACH.map((share, i) => (
        <circle key={share} cx={x} cy={y} r={Math.round(Math.min(width, height) * share)} fill={sky[i + 1]} />
      ))}
      <path d={beams} fill="#ffffff" opacity=".07" />
    </svg>
  );
}

/** La que muestra una billetera: un cuadrado, de borde a borde. */
export function squareBadge(face: BadgeFace, side: number) {
  const medal = Math.round(side * 0.95);
  const edge = Math.round((side - medal) / 2);
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex" }}>
      {badgeSkyPicture({ width: side, height: side, x: side / 2, y: side / 2, sky: face.back })}
      <div style={{ position: "absolute", left: edge, top: edge, display: "flex" }}>{medalPicture(face, medal)}</div>
    </div>
  );
}
