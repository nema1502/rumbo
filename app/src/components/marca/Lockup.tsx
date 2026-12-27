// El logo con el nombre para next/og, que arma la imagen de un enlace compartido sin conocer el tema ni nuestra letra: va todo
// dibujado y con sus colores escritos. En una página van LogoRumbo y la palabra (Marca.tsx).
import { ARO, TIP_COLOR, draw } from "./aro.ts";
import { LOCKUP, NAME } from "./wordmark.ts";

export function Lockup({ height, ink }: { height: number; ink: string }) {
  const mark = draw(ARO);
  return (
    <svg width={Math.round((height * LOCKUP.width) / LOCKUP.height)} height={height} viewBox={`0 0 ${LOCKUP.width} ${LOCKUP.height}`}>
      <g transform={LOCKUP.mark}>
        <path d={mark.ink} fill={ink} />
        <path d={mark.tip} fill={TIP_COLOR} />
      </g>
      <g transform={LOCKUP.name}>
        <path d={NAME} fill={ink} />
      </g>
    </svg>
  );
}
