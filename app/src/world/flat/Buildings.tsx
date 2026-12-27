// Lo que se construye en cada lugar de la isla. Cada dibujo está parado en el 0, 0 (el piso) y crece hacia arriba; la luz
// viene de la izquierda, así que el lado derecho va en sombra. Techos, toldos y telas llevan el color del evento.
import type { ReactNode } from "react";
import { ICONS } from "../icon-paths.ts";
import type { EmblemId, PlaceId } from "../types.ts";
import type { FlatColor, Paint } from "./palette.ts";

export interface BuildingProps {
  c: Paint;
  emblem: EmblemId;
  /** La inscripción ya abrió: la puerta se abre. */
  open: boolean;
}

export function Shadow({ c, width, height = width * 0.3 }: { c: Paint; width: number; height?: number }) {
  return <ellipse cy="1" rx={width} ry={height} fill={c("shadow")} opacity=".16" />;
}

/** Las rayas de un toldo, de la más angosta de arriba a la onda de abajo. */
function Awning({ c, top, bottom, y, drop, colors }: { c: Paint; top: number; bottom: number; y: number; drop: number; colors: [FlatColor, FlatColor] }) {
  const stripes = 6;
  const wave = bottom / stripes;
  return Array.from({ length: stripes }, (_, i) => {
    const edge = (width: number, step: number) => (width * (2 * step - stripes)) / stripes;
    const path = `M${edge(top, i)} ${y}H${edge(top, i + 1)}L${edge(bottom, i + 1)} ${y + drop}a${wave} ${wave * 0.9} 0 0 1 ${-2 * wave} 0Z`;
    return <path key={i} d={path} fill={c(colors[i % 2 === 0 ? 0 : 1])} />;
  });
}

function Gate({ c, open }: BuildingProps) {
  const tower = (x: number, pennant: FlatColor) => (
    <g transform={`translate(${x})`}>
      <path d="M-5.5 0V-27H5.5V0Z" fill={c("cream")} />
      <path d="M1.5 0V-27H5.5V0Z" fill={c("creamShade")} />
      <path d="M-6.5-4H6.5V1.5H-6.5Z" fill={c("ink")} />
      <rect x="-2" y="-19" width="4" height="7" rx="2" fill={c("window")} />
      <path d="M0-38V-48" stroke={c("ink")} strokeWidth="1.2" />
      <path d="M.5-48 9-45 .5-42Z" fill={c(pennant)} />
      <path d="M-8.5-26 0-40 8.5-26Z" fill={c("accent")} />
      <path d="M0-40 8.5-26H2Z" fill={c("accentDark")} />
    </g>
  );
  return (
    <>
      <Shadow c={c} width={29} height={8} />
      <path d="M-12.5 1V-24H12.5V1Z" fill={c(open ? "path" : "wood")} />
      {open ? (
        <path d="M-12.5-20-7.5-16V6L-12.5 2ZM12.5-20 7.5-16V6L12.5 2Z" fill={c("wood")} />
      ) : (
        <>
          <path d="M-8.5-22V1M-4.3-22V1M4.3-22V1M8.5-22V1" stroke={c("woodDark")} strokeWidth=".8" opacity=".6" />
          <path d="M0-22V1" stroke={c("woodDark")} strokeWidth="1.6" />
          <path d="M-2.5-9h.01M2.5-9h.01" stroke={c("gold")} strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {tower(-17.5, "gold")}
      {tower(17.5, "teal")}
      <rect x="-13.5" y="-31" width="27" height="10" rx="1.5" fill={c("accent")} />
      <path d="M-8-27.5H8M-5-24.3H5" stroke={c("onAccent")} strokeWidth="1.5" strokeLinecap="round" />
      <rect x="-15.5" y="-34.5" width="31" height="4.5" rx="1.8" fill={c("ink")} />
    </>
  );
}

/** El puesto de comida, con una salteña en el techo. */
function Food({ c }: BuildingProps) {
  return (
    <>
      <Shadow c={c} width={27} height={8} />
      <path d="M-19 0V-28M19 0V-28" stroke={c("ink")} strokeWidth="2" />
      <path d="M-18-27H18V-13H-18Z" fill={c("creamShade")} />
      <path d="M-12-14v-5h9v5Z" fill={c("metalDark")} />
      <path d="M-13-19h11" stroke={c("ink")} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M2-14.5a5 3.6 0 0 1 10 0Z" fill={c("gold")} />
      <rect x="-20" y="-12" width="40" height="12.5" rx="1.5" fill={c("cream")} />
      <path d="M9-12H20V.5H9Z" fill={c("creamShade")} />
      <path d="M-20-4.5H20" stroke={c("accent")} strokeWidth="2.2" />
      <rect x="-22" y="-14.5" width="44" height="3.8" rx="1.6" fill={c("wood")} />
      <Awning c={c} top={17} bottom={24} y={-39} drop={12} colors={["accent", "cream"]} />
      <path d="M-11-39C-12-50 12-50 11-39Q0-35.5-11-39Z" fill={c("goldDark")} />
      <path d="M-8.5-39C-8-46.5 8-46.5 8.5-39Q0-36.5-8.5-39Z" fill={c("gold")} />
    </>
  );
}

function Coffee({ c }: BuildingProps) {
  return (
    <>
      <Shadow c={c} width={26} height={9} />
      <ellipse cy="-1.5" rx="23" ry="8.4" fill={c("accentDark")} />
      <ellipse cy="-3.5" rx="23" ry="8.4" fill={c("accent")} />
      <ellipse cy="-3.8" rx="19" ry="6.6" fill={c("cream")} />
      <path d="M13-23c12-2 12 14-3 13" fill="none" stroke={c("creamShade")} strokeWidth="4.6" strokeLinecap="round" />
      <path d="M-16.5-29C-16.5-12-11-4.5 0-4.5S16.5-12 16.5-29Z" fill={c("cream")} />
      <path d="M4-4.8C12-7 16.5-14 16.5-29H10C10-17 9-9 4-4.8Z" fill={c("creamShade")} />
      <path d="M-2-11.5c-5-3.5-6-6-6-8a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 2-1 4.5-6 8Z" fill={c("accent")} />
      <ellipse cy="-29" rx="16.5" ry="5.6" fill={c("creamShade")} />
      <ellipse cy="-28.6" rx="13.8" ry="4.3" fill={c("coffee")} />
      <path d="M-7-28.5c2-2 7-2 8 0s5 1.5 6-.5" fill="none" stroke={c("wood")} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M-4-36c-3-3.5 3-5.5 0-10M5-37c-3-3.5 3-5.5 0-10" fill="none" stroke={c("foam")} strokeWidth="2.2" strokeLinecap="round" opacity=".75" />
    </>
  );
}

function Shirts({ c }: BuildingProps) {
  const shirt = (x: number, y: number, scale: number, color: FlatColor) => (
    <path
      d="M-3 0C-1.5 2 1.5 2 3 0L7 2.4 9.5 7.4 5.8 9V18.5H-5.8V9L-9.5 7.4-7 2.4Z"
      transform={`translate(${x} ${y}) scale(${scale})`}
      fill={c(color)}
    />
  );
  return (
    <>
      <Shadow c={c} width={28} height={8} />
      <path d="M-22 0V-34M22 0V-34" stroke={c("woodDark")} strokeWidth="2.6" />
      <path d="M-25-34H25" stroke={c("ink")} strokeWidth="3" strokeLinecap="round" />
      {shirt(-14.5, -32, 1, "cream")}
      {shirt(14.5, -32, 1, "teal")}
      {shirt(0, -34, 1.4, "accentDark")}
      {shirt(-0.7, -34, 1.34, "accent")}
      <path d="M0-23.5l1.7 3.5 3.9.5-2.8 2.7.7 3.8L0-14.9l-3.5 1.9.7-3.8-2.8-2.7 3.9-.5Z" fill={c("onAccent")} />
      <path d="M-24-6.5H24V1H-24Z" fill={c("wood")} />
      <path d="M-24-6.5H24V-4H-24Z" fill={c("cream")} opacity=".35" />
    </>
  );
}

function Booths({ c }: BuildingProps) {
  const booth = (x: number, y: number, color: FlatColor) => (
    <g transform={`translate(${x} ${y})`}>
      <Shadow c={c} width={13} height={4.5} />
      <path d="M-9-14H9V-7H-9Z" fill={c("creamShade")} />
      <path d="M-9.5-7.5H9.5V.5H-9.5Z" fill={c("cream")} />
      <path d="M3.5-7.5H9.5V.5H3.5Z" fill={c("creamShade")} />
      <path d="M0-21V-29" stroke={c("ink")} strokeWidth="1.1" />
      <path d="M.5-29 7.5-26.7.5-24.3Z" fill={c(color)} />
      <Awning c={c} top={7} bottom={12} y={-22} drop={7} colors={[color, "cream"]} />
    </g>
  );
  return (
    <>
      {booth(1, -13, "sky")}
      {booth(-15, 1, "accent")}
      {booth(15, 4, "gold")}
    </>
  );
}

/** Las bolitas del bombo, siempre en el mismo desorden. */
const RAFFLE_BALLS: readonly (readonly [number, number, FlatColor])[] = [
  [-6, -20, "accent"], [0, -18, "teal"], [6, -20, "gold"], [-3, -24, "sky"], [3.5, -25, "accentLight"], [-8, -26, "gold"], [8.5, -26, "sky"],
];

function Raffle({ c }: BuildingProps) {
  return (
    <>
      <Shadow c={c} width={27} height={8} />
      <path d="M-17 1-13.5-9H13.5L17 1Z" fill={c("accent")} />
      <path d="M6 1 5-9H13.5L17 1Z" fill={c("accentDark")} />
      <path d="M-13-8V-26M13-8V-26" stroke={c("goldDark")} strokeWidth="2.6" strokeLinecap="round" />
      <circle cy="-26" r="13" fill={c("waterLight")} opacity=".9" />
      {RAFFLE_BALLS.map(([x, y, color]) => (
        <circle key={`${x} ${y}`} cx={x} cy={y} r="2.9" fill={c(color)} />
      ))}
      <circle cy="-26" r="13" fill="none" stroke={c("gold")} strokeWidth="2.6" />
      <path d="M0-39V-13" stroke={c("gold")} strokeWidth="1.2" />
      <path d="M13-26h6v6" fill="none" stroke={c("ink")} strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="19" cy="-19" r="2" fill={c("gold")} />
      <path d="M14-9H28V2H14Z" fill={c("teal")} />
      <path d="M13-12H29V-7.5H13Z" fill={c("teal")} />
      <path d="M21-12V2M21-12c-2-5-7-4-5-.5M21-12c2-5 7-4 5-.5" fill="none" stroke={c("gold")} strokeWidth="1.8" />
    </>
  );
}

function Stage({ c, emblem }: BuildingProps) {
  const curtain = "M-29-45H-18C-20-35-18-26-22-14H-29Z";
  const folds = "M-25.5-44C-26-33-25-24-26-14";
  return (
    <>
      <Shadow c={c} width={35} height={9} />
      <path d="M-29-44H29V-14H-29Z" fill={c("ink")} />
      <g transform="translate(-10 -40.5) scale(.83)" fill="none" stroke={c("cream")} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={ICONS[emblem]} />
      </g>
      <path d={curtain} fill={c("accent")} />
      <path d={folds} fill="none" stroke={c("accentDark")} strokeWidth="1.6" />
      <g transform="scale(-1 1)">
        <path d={curtain} fill={c("accent")} />
        <path d={folds} fill="none" stroke={c("accentDark")} strokeWidth="1.6" />
      </g>
      <path d="M-31-6-27-15H27L31-6Z" fill={c("wood")} />
      <path d="M-31-6.5H31V1.5H-31Z" fill={c("woodDark")} />
      <path d="M-8-3.5H8V3.5H-8Z" fill={c("wood")} />
      <rect x="-31" y="-49" width="62" height="5" rx="1.8" fill={c("ink")} />
      <path d="M-14-43h.01M0-43h.01M14-43h.01" stroke={c("gold")} strokeWidth="3.6" strokeLinecap="round" />
      <path d="M0-9V-20" stroke={c("metal")} strokeWidth="1.3" />
      <circle cy="-21" r="2" fill={c("metalDark")} />
    </>
  );
}

/** El faro donde se vota, con la urna al lado. De noche alumbra. */
function Vote({ c }: BuildingProps) {
  return (
    <>
      <g fill={c("gold")} opacity={c("glow")}>
        {/* El haz se pierde con la distancia: son cuatro, uno adentro del otro */}
        {[0.42, 0.62, 0.82, 1].map((reach) => (
          <path key={reach} d="M0 0 84-17A86 44 0 0 1 84 21ZM0 0-78-11A80 34 0 0 0-78 17Z" transform={`translate(0 -51) scale(${reach})`} opacity=".1" />
        ))}
        <circle cy="-51" r="19" opacity=".16" />
        <circle cy="-51" r="12" opacity=".3" />
      </g>
      <Shadow c={c} width={20} height={7} />
      <ellipse cx="-9" cy="-1" rx="7" ry="4.5" fill={c("metalDark")} />
      <ellipse cx="7" cy="0" rx="8" ry="4.5" fill={c("metal")} />
      <path d="M-9.5 0-6.5-43H6.5L9.5 0Z" fill={c("cream")} />
      <path d="M-8.9-9-8.3-18H8.3L8.9-9ZM-7.7-27-7.1-36H7.1L7.7-27Z" fill={c("accent")} />
      <path d="M3.5 0 2.5-43H6.5L9.5 0Z" fill={c("shadow")} opacity=".18" />
      <path d="M-2.8 0V-5.5a2.8 2.8 0 0 1 5.6 0V0Z" fill={c("ink")} />
      <path d="M-5-55H5V-45H-5Z" fill={c("gold")} />
      <path d="M-1.8-55V-45M1.8-55V-45" stroke={c("ink")} strokeWidth="1" />
      <rect x="-9.5" y="-46.5" width="19" height="3.6" rx="1.4" fill={c("ink")} />
      <path d="M-7.5-54.5 0-64 7.5-54.5Z" fill={c("accent")} />
      <path d="M0-64 7.5-54.5H1.5Z" fill={c("accentDark")} />
      <circle cy="-65" r="1.7" fill={c("gold")} />
      <path d="M16-17H23V-9H16Z" fill={c("foam")} />
      <path d="M12.5-11H26.5V2H12.5Z" fill={c("accent")} />
      <path d="M21-11H26.5V2H21Z" fill={c("accentDark")} />
      <path d="M15.5-10.5H23.5" stroke={c("ink")} strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

function Teams({ c }: BuildingProps) {
  const table = (x: number, y: number, color: FlatColor) => (
    <g transform={`translate(${x} ${y})`}>
      <Shadow c={c} width={12} height={4.5} />
      <path d="M0 0V-8" stroke={c("ink")} strokeWidth="2.6" />
      <ellipse cy="-8" rx="13" ry="5.4" fill={c("creamShade")} />
      <ellipse cy="-9.5" rx="13" ry="5.4" fill={c("cream")} />
      <path d="M8.5-9V-26" stroke={c("ink")} strokeWidth="1.2" />
      <path d="M9-26 18-23 9-20Z" fill={c(color)} />
      <path d="M-7-18.5H3.5L4.5-10H-6Z" fill={c("ink")} />
      <path d="M-5.5-17H2.3L3-11.5H-4.8Z" fill={c("waterLight")} />
      <path d="M-6-10H4.5L6.5-7H-4Z" fill={c("metalDark")} />
    </g>
  );
  return (
    <>
      {table(1, -13, "teal")}
      {table(-15, 1, "accent")}
      {table(15, 4, "gold")}
    </>
  );
}

function Fountain({ c }: BuildingProps) {
  return (
    <>
      <Shadow c={c} width={29} height={12} />
      <path d="M-25-3V3A25 11 0 0 0 25 3V-3Z" fill={c("creamShade")} />
      <ellipse cy="-3" rx="25" ry="11" fill={c("cream")} />
      <ellipse cy="-3" rx="21" ry="8.4" fill={c("water")} />
      <path d="M-15-1c4 4 12 5 17 4M8-8c4 0 7 1 9 3" fill="none" stroke={c("waterLight")} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M-3.5-2-2.5-18H2.5L3.5-2Z" fill={c("creamShade")} />
      <g fill="none" stroke={c("waterLight")} strokeWidth="1.9" strokeLinecap="round">
        <path d="M-12-20C-19-19-19-8-17-4M-7-17C-11-15-11-7-10-1" />
        <path d="M12-20C19-19 19-8 17-4M7-17C11-15 11-7 10-1" />
      </g>
      <path d="M-13.5-22C-12-15-5-14 0-14S12-15 13.5-22Z" fill={c("cream")} />
      <path d="M5-14.3C9-15.5 12.5-17 13.5-22H8C8-18 7-15.5 5-14.3Z" fill={c("creamShade")} />
      <ellipse cy="-22" rx="13.5" ry="4.6" fill={c("creamShade")} />
      <path d="M-9.5-22C-8-31 8-31 9.5-22A9.5 3.2 0 0 1-9.5-22Z" fill={c("gold")} />
      <path d="M-6-23.5h4M1-22.5h4.5M-3-26.5H1M3-25.5h3" stroke={c("goldDark")} strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="0" cy="-32" r="3.6" fill={c("gold")} />
      <circle cx="0" cy="-32" r="1.9" fill="none" stroke={c("goldDark")} strokeWidth="1" />
    </>
  );
}

export const BUILDINGS: Record<PlaceId, (props: BuildingProps) => ReactNode> = {
  gate: Gate,
  food: Food,
  coffee: Coffee,
  shirts: Shirts,
  booths: Booths,
  raffle: Raffle,
  stage: Stage,
  vote: Vote,
  teams: Teams,
  fountain: Fountain,
};
