// Lo que se pone encima de la isla para decir algo: la bandera del evento, el lugar que sigue, dónde está quien mira,
// los números y lo que todavía se puede sumar.
import { ICONS } from "../icon-paths.ts";
import { PLACES, placeIcon, placePoint } from "../places.ts";
import type { PlaceId, ThemeId, WorldLook } from "../types.ts";
import type { Paint } from "./palette.ts";
import { FLAG, buoyOnPaper, lying, onPaper, placeOnPaper, round } from "./view.ts";

/** Un dibujo de línea (icon-paths.ts) centrado en el 0, 0. */
function LineIcon({ d, size, color, weight = 2 }: { d: string; size: number; color: string; weight?: number }) {
  return (
    <g transform={`scale(${round(size / 2.4) / 10}) translate(-12 -12)`} fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </g>
  );
}

/** En chico la tela crece y el mástil se acorta: si no, la bandera se saldría del papel. */
const MINI_MAST = 47;

/** La bandera va plantada en el aro, ahí donde apunta la aguja: el rumbo de hoy es este evento. */
export function Flag({ c, look, mini, paper = false }: { c: Paint; look: WorldLook; mini: boolean; paper?: boolean }) {
  const { x, y } = FLAG.base;
  const mast = mini ? MINI_MAST : FLAG.mast;
  // El logo va sobre una tela clara: no se sabe de qué color es.
  const [cloth, fold] = look.logoUrl || paper ? (["cream", "creamShade"] as const) : (["accent", "accentDark"] as const);
  return (
    <g transform={`translate(${round(x)} ${round(y)}) scale(${mini ? 1.35 : 1})`}>
      <ellipse rx="6" ry="3" fill={c("shadow")} opacity=".35" />
      <path d={`M0 0V${-mast}`} stroke={c("wood")} strokeWidth="3.4" strokeLinecap="round" />
      <circle cy={-mast - 2} r="3.4" fill={c("gold")} />
      <g transform={`translate(0 ${-mast})`}>
        <path d="M2 4C14-2 26 10 40 5S58 2 66 6V46C56 41 46 49 34 45S12 40 2 45Z" fill={c(cloth)} />
        <path d="M45 3.7C40 14 50 28 44 45.5 52 43 58 42 66 46V6C58 2 52 2 45 3.7Z" fill={c(fold)} opacity=".45" />
        {look.logoUrl ? (
          <image href={look.logoUrl} {...FLAG.logo} preserveAspectRatio="xMidYMid meet" />
        ) : (
          <g transform="translate(34 25)">
            <LineIcon d={ICONS[look.emblem]} size={30} color={c(paper ? "accentDark" : "onAccent")} weight={2.3} />
          </g>
        )}
      </g>
    </g>
  );
}

/** El piso del lugar que sigue, prendido. */
export function NextHalo({ c, id }: { c: Paint; id: PlaceId }) {
  const { x, y } = placeOnPaper(id);
  return (
    <g transform={`translate(${round(x)} ${round(y)})`} className="flat-next">
      <ellipse {...lying(39)} fill={c("bulb")} opacity=".6" />
      <ellipse {...lying(39)} fill="none" stroke={c("point")} strokeWidth="3.4" strokeDasharray="9 7" strokeLinecap="round" />
    </g>
  );
}

/** Arriba de un lugar, a la altura de lo que hay ahí. */
function above(id: PlaceId, scale: number): string {
  const { x, z } = placePoint(id);
  const ground = onPaper(x, z);
  const top = onPaper(x, z, PLACES[id].height);
  return `translate(${round(top.x)} ${round(ground.y + (top.y - ground.y) * scale)})`;
}

/** Lo que ocupa la etiqueta del número: el pin de quien mira se para encima. */
const BADGE_HEIGHT = 22;

/** El pin de quien mira, parado en el 0, 0. */
export function PersonPin({ c }: { c: Paint }) {
  return (
    <g className="flat-viewer">
      <path d="M0-4C-5-12-13-17-13-26a13 13 0 0 1 26 0C13-17 5-12 0-4Z" fill={c("point")} stroke={c("foam")} strokeWidth="2.6" strokeLinejoin="round" />
      <circle cy="-29.5" r="4" fill={c("foam")} />
      <path d="M-7-18.5a7 6 0 0 1 14 0Z" fill={c("foam")} />
    </g>
  );
}

/** Dónde está quien mira. */
export function ViewerPin({ c, id, scale, overBadge }: { c: Paint; id: PlaceId; scale: number; overBadge: boolean }) {
  return (
    <g transform={`${above(id, scale)} translate(0 ${overBadge ? -BADGE_HEIGHT : 0})`}>
      <PersonPin c={c} />
    </g>
  );
}

interface CountBadgeProps {
  c: Paint;
  id: PlaceId;
  theme: ThemeId;
  count: number;
  scale: number;
}

export function CountBadge({ c, id, theme, count, scale }: CountBadgeProps) {
  const digits = String(count);
  const width = 31 + digits.length * 8.5;
  return (
    <g transform={`${above(id, scale)} translate(${-width / 2} -24)`}>
      <rect width={width} height={BADGE_HEIGHT} rx={BADGE_HEIGHT / 2} fill={c("cream")} stroke={c("ink")} strokeOpacity=".18" />
      <g transform="translate(14 11)">
        <LineIcon d={ICONS[placeIcon(id, theme)]} size={14} color={c("ink")} weight={2.6} />
      </g>
      <text x="24" y="16" fontSize="14" fontWeight="800" fontFamily="var(--display), sans-serif" fill={c("ink")}>
        {digits}
      </text>
    </g>
  );
}

/** Lo que se puede sumar espera en el agua, sin pintar. */
export function Buoy({ c, id, theme }: { c: Paint; id: PlaceId; theme: ThemeId }) {
  const { x, y } = buoyOnPaper(id);
  return (
    <g transform={`translate(${x} ${y})`}>
      {theme === "island" && <ellipse cy="4" {...lying(17)} fill={c("foam")} opacity=".5" />}
      <path d="M-11-3 -8 5H8L11-3Z" fill={c("accent")} />
      <circle cy="-15" r="15.5" fill={c("foam")} stroke={c("ink")} strokeWidth="1.6" strokeDasharray="4 4" />
      <g transform="translate(0 -15)">
        <LineIcon d={ICONS[placeIcon(id, theme)]} size={18} color={c("ink")} />
      </g>
    </g>
  );
}
