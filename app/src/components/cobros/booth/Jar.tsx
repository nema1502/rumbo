// El frasco del stand, con una moneda por venta: se llena durante el día. Con más ventas que las que entran, queda lleno, y lo que dice
// cuánto hay es el número.
import { cssName, type FlatColor } from "@/world/flat/palette.ts";
import "./booth.css";

const c = (color: FlatColor): string => `var(${cssName(color)})`;

/** Las monedas de abajo hacia arriba, de a tres por capa y siempre en el mismo desorden. */
const SPOTS = Array.from({ length: 27 }, (_, i) => {
  const layer = Math.floor(i / 3);
  const side = [-15, 15, 0][i % 3]!;
  return { x: 50 + side + 3 * Math.sin(i * 2.4), y: 103 - layer * 7.4 - (i % 3 === 2 ? 3 : 0) };
});

/** `count`: cuántas ventas. `isNew`: la última acaba de entrar, y cae. */
export function Jar({ count, isNew = false, className = "" }: { count: number; isNew?: boolean; className?: string }) {
  const coins = SPOTS.slice(0, count);
  return (
    <svg className={`jar ${className}`} viewBox="0 0 100 124" aria-hidden="true">
      <ellipse cx="50" cy="116" rx="42" ry="6" fill={c("shadow")} opacity=".16" />
      <path d="M22 22H78C78 30 92 32 92 46V102C92 112 84 116 74 116H26C16 116 8 112 8 102V46C8 32 22 30 22 22Z" fill={c("waterLight")} opacity=".62" />
      {coins.map(({ x, y }, i) => (
        <g key={i} className={isNew && i === coins.length - 1 ? "jar-lands" : undefined}>
          <path d={`M${x - 15} ${y}v5a15 6 0 0 0 30 0v-5Z`} fill={c("goldDark")} />
          <ellipse cx={x} cy={y} rx="15" ry="6" fill={c("gold")} />
          <ellipse cx={x} cy={y} rx="9.5" ry="3.4" fill="none" stroke={c("goldDark")} strokeWidth="1.4" />
        </g>
      ))}
      <path d="M22 22H78C78 30 92 32 92 46V102C92 112 84 116 74 116H26C16 116 8 112 8 102V46C8 32 22 30 22 22Z" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="4" />
      <path d="M18 50V94" stroke="#fff" strokeOpacity=".7" strokeWidth="6" strokeLinecap="round" />
      <path d="M18 12H82V24H18Z" fill={c("waterLight")} opacity=".9" />
      <path d="M18 12H82V24H18Z" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="3.5" strokeLinejoin="round" />
    </svg>
  );
}
