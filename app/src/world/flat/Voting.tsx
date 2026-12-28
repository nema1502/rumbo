// Donde se vota, con la urna al lado: en la isla es un faro y en el espacio, un observatorio.
import type { Paint } from "./palette.ts";
import { Shadow } from "./Shadow.tsx";

/** La urna, a la derecha del edificio. */
function BallotBox({ c }: { c: Paint }) {
  return (
    <>
      <path d="M16-17H23V-9H16Z" fill={c("foam")} />
      <path d="M12.5-11H26.5V2H12.5Z" fill={c("accent")} />
      <path d="M21-11H26.5V2H21Z" fill={c("accentDark")} />
      <path d="M15.5-10.5H23.5" stroke={c("ink")} strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

/** El faro. De noche alumbra. */
export function Lighthouse({ c }: { c: Paint }) {
  return (
    <>
      <g className="flat-beam" fill={c("gold")} opacity={c("glow")}>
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
      <BallotBox c={c} />
    </>
  );
}

/** El observatorio: la cúpula abierta, con el telescopio que asoma por la ranura. */
export function Observatory({ c }: { c: Paint }) {
  return (
    <>
      {/* La luz que sale para arriba, por donde se van las estrellas */}
      <g className="flat-beam" fill={c("bulb")}>
        {[0.55, 0.78, 1].map((reach) => (
          <path key={reach} d="M-2.6 0-17-46A24 10 0 0 1 17-46L2.6 0Z" transform={`translate(15.6 -52.5) rotate(38) scale(${reach})`} opacity=".1" />
        ))}
      </g>
      <Shadow c={c} width={24} height={8} />
      <ellipse cx="-15" cy="-1" rx="7" ry="4.5" fill={c("metalDark")} />
      <path d="M-16.5 1V-2.5H16.5V1A16.5 4.6 0 0 1-16.5 1Z" fill={c("ink")} />
      <path d="M-15-1.5V-24H15V-1.5A15 4 0 0 1-15-1.5Z" fill={c("cream")} />
      <path d="M6 2.2V-24H15V-1.5A15 4 0 0 1 6 2.2Z" fill={c("creamShade")} />
      <path d="M-15-5.5A15 4 0 0 0 15-5.5V-1.5A15 4 0 0 1-15-1.5Z" fill={c("accent")} />
      <rect x="-11.5" y="-18" width="4.4" height="7.5" rx="1.6" fill={c("window")} />
      <rect x="8" y="-18" width="4" height="7.5" rx="1.6" fill={c("window")} />
      <path d="M-3 1.6V-8a3 3 0 0 1 6 0V1.6Z" fill={c("ink")} />
      <path d="M-15.5-24A15.5 16.5 0 0 1 15.5-24Z" fill={c("accent")} />
      <path d="M8.5-24C8.5-31 6-37 2.5-40.4A15.5 16.5 0 0 1 15.5-24Z" fill={c("accentDark")} />
      <path d="M3.6-40C8-36.5 10.5-31 10.8-24H5.6C5.4-30.5 3.4-36.5-.6-40.5A15 16 0 0 1 3.6-40Z" fill={c("bulb")} />
      <g transform="translate(5.6 -36) rotate(38)">
        <path d="M-3.4 2-2.9-19H2.9L3.4 2Z" fill={c("cream")} />
        <path d="M.8 2 .7-19H2.9L3.4 2Z" fill={c("creamShade")} />
        <rect x="-4" y="-21.5" width="8" height="5" rx="1.2" fill={c("accent")} />
        <path d="M-3.2-10.5H3.2" stroke={c("ink")} strokeWidth="1.6" />
      </g>
      <rect x="-17" y="-26" width="34" height="3.6" rx="1.6" fill={c("ink")} />
      <path d="M-13.5-24.2h.01M-9-24.2h.01M-4.5-24.2h.01M0-24.2h.01M4.5-24.2h.01M9-24.2h.01M13.5-24.2h.01" stroke={c("gold")} strokeWidth="1.9" strokeLinecap="round" />
      <BallotBox c={c} />
    </>
  );
}
