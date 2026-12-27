// Lo que se pone encima de la isla para decir algo: la bandera del evento, el lugar que sigue, dónde está quien mira,
// los números y lo que todavía se puede sumar.
import { ICONS } from "../icon-paths.ts";
import { PLACES } from "../places.ts";
import type { PlaceId, WorldLook } from "../types.ts";
import { flat } from "./Crowd.tsx";
import type { Paint } from "./palette.ts";
import { HEADING, RING, bearing, onPaper, placeOnPaper, round } from "./view.ts";
import { placePoint } from "../places.ts";

function LineIcon({ d, size, color, weight = 2 }: { d: string; size: number; color: string; weight?: number }) {
  const scale = size / 24;
  return (
    <path d={d} transform={`translate(${-size / 2} ${-size / 2}) scale(${round(scale * 10) / 10})`} fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
  );
}

/** La bandera va plantada en el aro, ahí donde apunta la aguja: el rumbo de hoy es este evento. */
export function Flag({ c, look, mini }: { c: Paint; look: WorldLook; mini: boolean }) {
  const { x, y } = bearing(HEADING, (RING.outer + RING.inner) / 2);
  // En chico la tela crece y el mástil se acorta, para que no se salga del papel.
  const mast = mini ? 47 : 66;
  const cloth = "M2-62C14-68 26-56 40-61S58-64 66-60V-20C56-25 46-17 34-21S12-26 2-21Z";
  return (
    <g transform={`translate(${round(x)} ${round(y)}) scale(${mini ? 1.35 : 1})`}>
      <ellipse rx="6" ry="3" fill={c("shadow")} opacity=".35" />
      <path d={`M0 0V${-mast}`} stroke={c("wood")} strokeWidth="3.4" strokeLinecap="round" />
      <circle cy={-mast - 2} r="3.4" fill={c("gold")} />
      <g transform={`translate(0 ${66 - mast})`}>
        <path d={cloth} fill={c(look.logoUrl ? "cream" : "accent")} />
        <path d="M45-62.3C40-52 50-38 44-20.5 52-23 58-24 66-20V-60C58-64 52-64 45-62.3Z" fill={c(look.logoUrl ? "creamShade" : "accentDark")} opacity=".45" />
        {look.logoUrl ? (
          <image href={look.logoUrl} x="8" y="-56" width="52" height="30" preserveAspectRatio="xMidYMid meet" />
        ) : (
          <g transform="translate(34 -41)">
            <LineIcon d={ICONS[look.emblem]} size={30} color={c("onAccent")} weight={2.3} />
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
      <ellipse {...flat(39)} fill={c("point")} opacity=".28" />
      <ellipse {...flat(39)} fill="none" stroke={c("point")} strokeWidth="3.4" strokeDasharray="9 7" strokeLinecap="round" />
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

/** Dónde está quien mira. */
export function ViewerPin({ c, id, scale }: { c: Paint; id: PlaceId; scale: number }) {
  return (
    <g transform={above(id, scale)}>
      <g className="flat-viewer">
        <path d="M0-4C-5-12-13-17-13-26a13 13 0 0 1 26 0C13-17 5-12 0-4Z" fill={c("point")} stroke={c("foam")} strokeWidth="2.6" strokeLinejoin="round" />
        <circle cy="-29.5" r="4" fill={c("foam")} />
        <path d="M-7-18.5a7 6 0 0 1 14 0Z" fill={c("foam")} />
      </g>
    </g>
  );
}

export function CountBadge({ c, id, count, scale }: { c: Paint; id: PlaceId; count: number; scale: number }) {
  const text = String(count);
  const width = 31 + text.length * 8.5;
  return (
    <g transform={above(id, scale)}>
      <rect x={round(-width / 2)} y="-24" width={round(width)} height="22" rx="11" fill={c("foam")} stroke={c("ink")} strokeOpacity=".18" />
      <g transform={`translate(${round(-width / 2 + 14)} -13)`}>
        <LineIcon d={ICONS[id]} size={14} color={c("accentDark")} weight={2.6} />
      </g>
      <text x={round(-width / 2 + 24)} y="-7.8" fontSize="14" fontWeight="800" fontFamily="var(--display), sans-serif" fill="#0f1c2e">
        {text}
      </text>
    </g>
  );
}

/** Lo que se puede sumar espera en el agua, sin pintar, en la dirección donde iría su lugar. */
export function Buoy({ c, id }: { c: Paint; id: PlaceId }) {
  const { x, y } = buoySpot(id);
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cy="4" {...flat(17)} fill={c("foam")} opacity=".5" />
      <path d="M-11-3 -8 5H8L11-3Z" fill={c("accent")} />
      <circle cy="-15" r="15.5" fill={c("foam")} stroke={c("ink")} strokeWidth="1.6" strokeDasharray="4 4" />
      <g transform="translate(0 -15)">
        <LineIcon d={ICONS[id]} size={18} color="#35455a" />
      </g>
    </g>
  );
}

/** A mitad de camino entre la costa y el aro. */
export function buoySpot(id: PlaceId): { x: number; y: number } {
  const { angle } = PLACES[id];
  const spot = bearing(180 - angle, 162);
  return { x: round(spot.x), y: round(spot.y) };
}
